/**
 * OmniFlow Phase 4 Optional Add-On: Lazy-Loaded WebGL / Three.js 3D Background Layer
 *
 * Strictly opt-in (`engineLayer: "webgl_3d"`):
 * - Zero top-level runtime `three` import (`import type` only).
 * - Dynamic `import('three')` executes ONLY when a shot explicitly enables `engineLayer: "webgl_3d"`.
 * - Reuses a single shared offscreen `WebGLRenderer` (`preserveDrawingBuffer: false`)
 *   with synchronous `ctx.drawImage()` composite onto the 2D canvas.
 * - Mobile export safety: internal resolution capped at `0.75x` (810×1440 on 1080×1920),
 *   graceful fallback to 2D on WebGL context loss or unsupported environments.
 * - Supports raw JSON primitives: `meshes[]` (incl. `capsule`, named dimensions,
 *   parent-child `parentId` hierarchy, `pivotOffset`, `kind: 'group'`, and `keyframes[]`),
 *   `lights[]`, `materials[]` (`roughness`, `clearCoat`, procedural `displacementMap`),
 *   `volumetricFog` (`FogExp2`), lightweight `hdriSky`, and opt-in `planarReflection`
 *   (half-res render target, max 1 plane).
 * - Future-proof note: `geometry: 'gltf'` / `gltfUrl` slot is reserved for future external
 *   model loading; `GLTFLoader` is intentionally not bundled yet.
 */

import type * as ThreeNS from 'three';
import { runAddonSafe } from './addonRegistry';
import {
  type BlueprintEasingOptions,
  evaluateCustomEasing,
  interpolateCssColor,
} from './universalKeyframeAddon';

import {
  attachFogClampingToMaterial,
  buildInvertedHullOutlineMesh,
  buildToonMaterial,
  normalizeToonGradientStops,
  normalizeWebgl3dOutline,
  WEBGL3D_MAX_OUTLINE_MESHES,
  type NormalizedWebgl3dOutline,
  type Webgl3dOutlineSpec,
} from './webgl3d/toonMaterialHelper';
import {
  buildProceduralCanvasTextureSet,
  computeAnimatedCanvasMapFrameKey,
  normalizeWebgl3dCanvasMap,
  renderAnimatedCanvasMapAtTime,
  renderCanvasMapToContext,
  resolveWebgl3dAnimatedCanvasMapCap,
  WEBGL3D_MAX_CANVAS_MAPS,
  WEBGL3D_MAX_CANVAS_TEX_SIZE,
  WEBGL3D_MIN_CANVAS_TEX_SIZE,
  type AnimatedCanvasMapHandle,
  type NormalizedWebgl3dCanvasMap,
  type Webgl3dCanvasMapSpec,
} from './webgl3d/proceduralCanvasTexture';
import {
  createAudioDriveEvalScratch,
  evaluateAudioDriveTracksInto,
  normalizeWebgl3dAudioDrive,
  type AudioDriveEnvelopes,
  type AudioDriveEvalOut,
  type NormalizedAudioDrive,
  type Webgl3dAudioDriveSpec,
} from './webgl3d/audioDriveHelper';
import {
  createPhysicsMotionScratch,
  evaluatePhysicsMotionInto,
  normalizeWebgl3dPhysicsMotion,
  type NormalizedWebgl3dPhysicsMotion,
  type Webgl3dPhysicsMotionOut,
  type Webgl3dPhysicsMotionSpec,
} from './webgl3d/physicsMotionHelper';
import {
  buildMaterialTextureMaps,
  type Webgl3dTextureMapsSpec,
} from './webgl3d/textureMapsHelper';
import {
  buildStaticMergeBucketKey,
  collectDynamicExcludedMeshIds,
  getAtlasSlotTransform,
  isMeshEligibleForStaticMerge,
  normalizeGeometryAttributesForMerge,
  normalizeWebgl3dInstanceContactShadow,
  normalizeWebgl3dInstances,
  resolveWebgl3dMeshCap,
  resolveWebgl3dPostMergeDrawCap,
  resolveWebgl3dTierCaps,
  WEBGL3D_ATLAS_CANVAS_SIZE,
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
  type NormalizedWebgl3dInstanceContactShadow,
  type Webgl3dInstanceContactShadowSpec,
  type Webgl3dInstancesInput,
} from './webgl3d/phase5CapEfficiency';
import {
  evaluateWebgl3dClipPlaneInto,
  normalizeWebgl3dClipPlanes,
  normalizeWebgl3dLazyDispose,
  shouldReleaseWebgl3dOnShotTransition,
  WEBGL3D_MAX_SCENE_CLIP_PLANES,
  WEBGL3D_MAX_SHOT_CLIP_PLANES,
  type NormalizedWebgl3dClipPlane,
  type NormalizedWebgl3dLazyDispose,
  type Webgl3dClipPlaneEvalOut,
  type Webgl3dClipPlaneSpec,
  type Webgl3dLazyDisposeSpec,
  type Webgl3dTubeRadiusStopInput,
} from './webgl3d/phase6CutawayAndTube';
import {
  computePathPolylineLength,
  drawProjectedWorldAnchors,
  evaluateCameraBankRollDeg,
  evaluateCameraDriftInto,
  evaluateCameraPathEasing,
  evaluateTerrainHeightAtXZ,
  evaluateWebgl3dCameraImpulsesInto,
  evaluateWebgl3dCameraKeyframesInto,
  extractMountedTerrainSampler,
  isDegeneratePathPolyline,
  normalizeWebgl3dCameraDrift,
  normalizeWebgl3dCameraImpulses,
  normalizeWebgl3dCameraKeyframes,
  normalizeWebgl3dCameraPath,
  normalizeWebgl3dLookAtMeshId,
  normalizeWebgl3dToneMapping,
  normalizeWebgl3dWorldAnchors,
  projectWorldAnchorNdcToScreenInto,
  resolveActiveCameraMode,
  sampleMountedTerrainHeight,
  sampleTerrainHeight,
  type NormalizedWebgl3dCameraImpulse,
  type Webgl3dCameraImpulseOut,
  type Webgl3dCameraImpulseSpec,
  WEBGL3D_CAMERA_COORD_LIMIT,
  WEBGL3D_CAMERA_ROLL_MAX,
  WEBGL3D_CAMERA_ROLL_MIN,
  WEBGL3D_MAX_CAMERA_KEYFRAMES,
  WEBGL3D_MAX_CAMERA_WAYPOINTS,
  WEBGL3D_MAX_WORLD_ANCHORS,
  WEBGL3D_MIN_PATH_CURVE_LENGTH,
  WEBGL3D_SAFE_ZONE_X_MAX,
  WEBGL3D_SAFE_ZONE_X_MIN,
  WEBGL3D_SAFE_ZONE_Y_MAX,
  WEBGL3D_SAFE_ZONE_Y_MIN,
  buildRibbonPathStripBuffers,
  buildTerrainHeightmapBuffers,
  mulberry32,
  normalizeWebgl3dRibbonPathSpec,
  normalizeWebgl3dTerrainSpec,
  resolveRibbonSegmentCap,
  resolveTerrainSegmentCap,
  WEBGL3D_MAX_TERRAIN_CARVE_PATHS,
  WEBGL3D_MAX_TERRAIN_CARVE_POINTS,
  WEBGL3D_MAX_TERRAIN_COLOR_STOPS,
  WEBGL3D_MAX_TERRAIN_OCTAVES,
  WEBGL3D_MAX_TERRAIN_SIZE,
  WEBGL3D_RIBBON_SEG_BALANCED,
  WEBGL3D_RIBBON_SEG_DRAFT,
  WEBGL3D_RIBBON_SEG_MASTER,
  WEBGL3D_TERRAIN_SEG_BALANCED,
  WEBGL3D_TERRAIN_SEG_DRAFT,
  WEBGL3D_TERRAIN_SEG_MASTER,
  buildInstancePhaseSeeds,
  canReuseMountedSharedWorld,
  computeSharedWorldKey,
  evaluateInstanceMotionAtInto,
  normalizeWebgl3dCameraFar,
  normalizeWebgl3dCullDistance,
  normalizeWebgl3dInstanceMotion,
  normalizeWebgl3dLightOverrides,
  normalizeWebgl3dMeshOverridesBase,
  normalizeWebgl3dSharedWorld,
  WEBGL3D_CAMERA_FAR_DEFAULT,
  WEBGL3D_CAMERA_FAR_MAX,
  WEBGL3D_CAMERA_FAR_MIN,
  WEBGL3D_CULL_DIST_MAX,
  WEBGL3D_CULL_DIST_MIN,
  WEBGL3D_MAX_DELTA_MESHES,
  WEBGL3D_MAX_LIGHT_OVERRIDES,
  WEBGL3D_MAX_MESH_OVERRIDES,
  type InstanceMotionEvalOut,
  type MountedTerrainSampler,
  type NormalizedWebgl3dCameraDrift,
  type NormalizedWebgl3dCameraKeyframe,
  type NormalizedWebgl3dCameraPath,
  type NormalizedWebgl3dInstanceMotion,
  type NormalizedWebgl3dLightOverride,
  type NormalizedWebgl3dMeshOverrideBase,
  type NormalizedWebgl3dRibbonPathSpec,
  type NormalizedWebgl3dSharedWorld,
  type NormalizedWebgl3dTerrainCarve,
  type NormalizedWebgl3dTerrainColorStop,
  type NormalizedWebgl3dTerrainSpec,
  type NormalizedWebgl3dToneMapping,
  type NormalizedWebgl3dWorldAnchor,
  type ProjectedWorldAnchor,
  type RibbonStripBuffers,
  type TerrainHeightmapBuffers,
  type Webgl3dActiveCameraMode,
  type Webgl3dCameraDriftOut,
  type Webgl3dCameraDriftSpec,
  type Webgl3dCameraKeyframeSpec,
  type Webgl3dCameraPathEasing,
  type Webgl3dCameraPathEvalOut,
  type Webgl3dCameraPathSpec,
  type Webgl3dElevationColorStopSpec,
  type Webgl3dInstanceMotionMode,
  type Webgl3dInstanceMotionSpec,
  type Webgl3dLightOverrideSpec,
  type Webgl3dMeshOverrideRawSpec,
  type Webgl3dPathPointInput,
  type Webgl3dRibbonPathSpec,
  type Webgl3dSharedWorldSpec,
  type Webgl3dTerrainCarveSpec,
  type Webgl3dTerrainSpec,
  type Webgl3dToneMappingMode,
  type Webgl3dWorldAnchorSpec,
} from './webgl3d/phase7WorldAndCamera';
import {
  buildExtrudeGeometry,
  buildTubeGeometry,
  normalizeWebgl3dExtrudeOutline,
  normalizeWebgl3dTubePath,
  normalizeWebgl3dTubeTaper,
  resampleLathePointsCatmullRom,
  weldLatheSeamNormals,
  WEBGL3D_MAX_EXTRUDE_CURVE_SEGMENTS,
  WEBGL3D_MAX_EXTRUDE_HOLES,
  WEBGL3D_MAX_EXTRUDE_PATH2D_POINTS,
  WEBGL3D_MAX_EXTRUDE_POINTS,
  WEBGL3D_MAX_TUBE_POINTS,
  WEBGL3D_MAX_TUBE_RADIAL_SEGMENTS,
  WEBGL3D_MAX_TUBE_SEGMENTS,
} from './webgl3d/curvedGeometryBuilder';
import {
  evaluateDampedNoise1D,
  evaluateGazeRotationOffset,
  normalizeWebgl3dGaze,
  type NormalizedWebgl3dGaze,
  type Webgl3dGazeRotOut,
  type Webgl3dGazeTargetSpec,
} from './webgl3d/rigMotionHelper';

import {
  clearWebgl3dRuntimeErrors,
  getWebgl3dRuntimeErrors,
  recordWebgl3dRuntimeError,
  subscribeWebgl3dRuntimeErrors,
  type Webgl3dRuntimeErrorEntry,
  type Webgl3dRuntimeErrorScope,
} from './webgl3d/webgl3dRuntimeDiagnostics';
import {
  expandWebgl3dAssetRefs,
  type Webgl3dModelAssetDef,
} from './webgl3d/model3dAssetExpander';
import {
  applyGlbCustomizationsAtTime,
  applyGlbMaterialOverrides,
  checkGlbInstancingTriangleGuard,
  normalizeGlbAnimationClip,
  normalizeGlbAttachToBone,
  normalizeGlbBoneOverrides,
  normalizeGlbHideNodes,
  normalizeGlbMorphOverrides,
  type GlbAnimationClipSpec,
  type GlbAttachToBoneSpec,
  type GlbBoneOverrideSpec,
  type GlbMorphOverrideInput,
  type GlbNodeEffectSpec,
  type GlbRuntimeObjectLike,
  type GlbRuntimeRigState,
} from './webgl3d/glbVaultCustomizer';
import {
  findEnabledVaultItemById,
  getVaultItemArrayBuffer,
  isCustomAssetVaultEnabled,
} from '../customAssetVaultService';
import {
  evaluateWebgl3dCameraPresetPose,
  evaluateWebgl3dLightFlickerMultiplier,
  evaluateWebgl3dLightPulseColorHex,
  evaluateWebgl3dLightPulseIntensity,
  isValidWebgl3dCameraPresetId,
  normalizeWebgl3dCameraPreset,
  normalizeWebgl3dContactShadow,
  normalizeWebgl3dEmissiveRim,
  normalizeWebgl3dEnvironment,
  normalizeWebgl3dGodRays,
  normalizeWebgl3dLightFlicker,
  normalizeWebgl3dLightPulse,
  normalizeWebgl3dSurfaceNoise,
  normalizeWebgl3dTerrainMicroNoise,
  normalizeWebgl3dVfxShader,
  normalizeWebgl3dVolumetricBeam,
  resolveWebgl3dMoodPreset,
  terrainMicroNoiseToSurfaceNoise,
  WEBGL3D_CAMERA_PRESET_IDS,
  WEBGL3D_LIGHT_PULSE_MODES,
  WEBGL3D_MAX_EMISSIVE_RIMS,
  WEBGL3D_MAX_GOD_RAYS,
  WEBGL3D_MOOD_IDS,
  WEBGL3D_MOOD_PRESETS,
  WEBGL3D_SURFACE_NOISE_PATTERNS,
  WEBGL3D_VFX_MODES,
  type NormalizedWebgl3dCameraPreset,
  type NormalizedWebgl3dContactShadow,
  type NormalizedWebgl3dEmissiveRim,
  type NormalizedWebgl3dEnvironment,
  type NormalizedWebgl3dGodRays,
  type NormalizedWebgl3dLightFlicker,
  type NormalizedWebgl3dLightPulse,
  type NormalizedWebgl3dSurfaceNoise,
  type NormalizedWebgl3dTerrainMicroNoise,
  type NormalizedWebgl3dVfxShader,
  type NormalizedWebgl3dVolumetricBeam,
  type Webgl3dCameraPoseOut,
  type Webgl3dCameraPresetId,
  type Webgl3dCameraPresetSpec,
  type Webgl3dContactShadowSpec,
  type Webgl3dEmissiveRimSpec,
  type Webgl3dEnvironmentSpec,
  type Webgl3dGodRaysSpec,
  type Webgl3dLightFlickerSpec,
  type Webgl3dLightPulseMode,
  type Webgl3dLightPulseSpec,
  type Webgl3dMoodId,
  type Webgl3dMoodPresetDefinition,
  type Webgl3dSurfaceNoisePattern,
  type Webgl3dSurfaceNoiseSpec,
  type Webgl3dTerrainMicroNoiseSpec,
  type Webgl3dVfxMode,
  type Webgl3dVfxShaderSpec,
  type Webgl3dVolumetricBeamSpec,
} from './webgl3d/cinematicPresets';
import {
  attachEmissiveRimToMaterial,
  attachSurfaceNoiseToMaterial,
  buildContactShadowMesh,
  buildGodRaysRig,
  buildRoomEnvironmentTarget,
  buildVfxShaderMaterial,
  buildVolumetricBeamMaterial,
  WEBGL3D_SHARED_MOD289_NOISE_GLSL,
  type GodRaysRigHandle,
  type VfxShaderBuildOptions,
  type VolumetricBeamBuildOptions,
} from './webgl3d/cinematicLightingHelper';
import {
  applyWebgl3dLodSegmentScale,
  evaluateWebgl3dCameraShake,
  isValidWebgl3dQualityMode,
  isValidWebgl3dShakePreset,
  normalizeWebgl3dBloom,
  normalizeWebgl3dCameraShake,
  normalizeWebgl3dPostProcess,
  normalizeWebgl3dQuality,
  resolveWebgl3dHybridSandwich,
  WEBGL3D_DEPTH_MODES,
  WEBGL3D_LAYER_ORDERS,
  WEBGL3D_MAX_BLOOM_GLOW_SPRITES,
  WEBGL3D_QUALITY_MODES,
  WEBGL3D_SHAKE_PRESETS,
  type NormalizedWebgl3dBloom,
  type NormalizedWebgl3dCameraShake,
  type NormalizedWebgl3dHybridSandwich,
  type NormalizedWebgl3dPostProcess,
  type NormalizedWebgl3dQualityProfile,
  type Webgl3dBloomSpec,
  type Webgl3dCameraShakeOut,
  type Webgl3dCameraShakeSpec,
  type Webgl3dDepthMode,
  type Webgl3dDofSpec,
  type Webgl3dLayerOrder,
  type Webgl3dPostProcessSpec,
  type Webgl3dQualityMode,
  type Webgl3dQualitySpec,
  type Webgl3dShakePreset,
} from './webgl3d/phase3QualityAndFx';
import {
  pickNumericOverride,
  resolveWithOverrides,
} from './webgl3d/overrideResolver';
import {
  buildBloomGlowSprite,
  buildSelectiveBloomComposer,
  buildSharedBloomGlowTexture,
  buildUnifiedHdrPostFxComposer,
  type PostFxAddonConstructors,
  type SelectiveBloomComposerHandle,
} from './webgl3d/selectiveBloomHelper';
import {
  buildDeterministicParticleSeeds,
  evaluateParticlePositionsInPlace,
  evaluateWebgl3dExpressionDelta,
  evaluateWebgl3dFootLock,
  isValidWebgl3dExpressionPreset,
  isValidWebgl3dExpressionRole,
  isValidWebgl3dFootLockMode,
  isValidWebgl3dParticlePreset,
  normalizeWebgl3dExpressionTrack,
  normalizeWebgl3dFootLock,
  normalizeWebgl3dParticleSystems,
  normalizeWebgl3dTrailRibbon,
  WEBGL3D_EXPRESSION_PRESETS,
  WEBGL3D_EXPRESSION_ROLES,
  WEBGL3D_FOOTLOCK_MODES,
  WEBGL3D_MAX_EXPRESSION_KEYS,
  WEBGL3D_MAX_PARTICLES_PER_SYSTEM,
  WEBGL3D_MAX_PARTICLE_SYSTEMS,
  WEBGL3D_MAX_TRAIL_RIBBONS,
  WEBGL3D_MAX_TRAIL_SEGMENTS,
  WEBGL3D_PARTICLE_BLEND_MODES,
  WEBGL3D_PARTICLE_PRESETS,
  type NormalizedWebgl3dExpressionKey,
  type NormalizedWebgl3dExpressionTrack,
  type NormalizedWebgl3dFootLock,
  type NormalizedWebgl3dParticleSystem,
  type NormalizedWebgl3dTrailRibbon,
  type Webgl3dExpressionChannelDelta,
  type Webgl3dExpressionDeltaOut,
  type Webgl3dExpressionKey,
  type Webgl3dExpressionPreset,
  type Webgl3dExpressionRole,
  type Webgl3dExpressionTrackSpec,
  type Webgl3dFootLockMode,
  type Webgl3dFootLockOut,
  type Webgl3dFootLockSpec,
  type Webgl3dParticleBlendMode,
  type Webgl3dParticlePreset,
  type Webgl3dParticleSystemSpec,
  type Webgl3dTrailRibbonSpec,
} from './webgl3d/phase4FxAndRig';
import {
  buildParticleSystemHandle,
  buildSharedParticleDotTexture,
  buildSharedParticlePuffTexture,
  buildTrailRibbonHandle,
  type ParticleSystemBuildOptions,
  type ParticleSystemHandle,
  type TrailRibbonHandle,
} from './webgl3d/particleTrailHelper';

export {
  normalizeToonGradientStops,
  normalizeWebgl3dOutline,
  normalizeWebgl3dCanvasMap,
  normalizeWebgl3dExtrudeOutline,
  normalizeWebgl3dTubePath,
  normalizeWebgl3dTubeTaper,
  evaluateDampedNoise1D,
  normalizeWebgl3dGaze,
  evaluateGazeRotationOffset,
  clearWebgl3dRuntimeErrors,
  getWebgl3dRuntimeErrors,
  recordWebgl3dRuntimeError,
  subscribeWebgl3dRuntimeErrors,
  expandWebgl3dAssetRefs,
  normalizeWebgl3dLightPulse,
  evaluateWebgl3dLightPulseIntensity,
  evaluateWebgl3dLightPulseColorHex,
  normalizeWebgl3dLightFlicker,
  evaluateWebgl3dLightFlickerMultiplier,
  normalizeWebgl3dContactShadow,
  normalizeWebgl3dGodRays,
  normalizeWebgl3dEnvironment,
  normalizeWebgl3dEmissiveRim,
  normalizeWebgl3dSurfaceNoise,
  normalizeWebgl3dTerrainMicroNoise,
  normalizeWebgl3dVolumetricBeam,
  buildVolumetricBeamMaterial,
  normalizeWebgl3dVfxShader,
  buildVfxShaderMaterial,
  type Webgl3dVolumetricBeamSpec,
  type NormalizedWebgl3dVolumetricBeam,
  type VolumetricBeamBuildOptions,
  type Webgl3dVfxMode,
  type Webgl3dVfxShaderSpec,
  type NormalizedWebgl3dVfxShader,
  type VfxShaderBuildOptions,
  type Webgl3dLightFlickerSpec,
  type NormalizedWebgl3dLightFlicker,
  terrainMicroNoiseToSurfaceNoise,
  normalizeWebgl3dCameraPreset,
  evaluateWebgl3dCameraPresetPose,
  computePathPolylineLength,
  drawProjectedWorldAnchors,
  evaluateCameraBankRollDeg,
  evaluateCameraDriftInto,
  evaluateCameraPathEasing,
  evaluateTerrainHeightAtXZ,
  evaluateWebgl3dCameraKeyframesInto,
  extractMountedTerrainSampler,
  isDegeneratePathPolyline,
  normalizeWebgl3dCameraDrift,
  normalizeWebgl3dCameraKeyframes,
  normalizeWebgl3dCameraPath,
  normalizeWebgl3dInstanceContactShadow,
  normalizeWebgl3dToneMapping,
  normalizeWebgl3dWorldAnchors,
  projectWorldAnchorNdcToScreenInto,
  resolveActiveCameraMode,
  sampleMountedTerrainHeight,
  sampleTerrainHeight,
  WEBGL3D_CAMERA_COORD_LIMIT,
  WEBGL3D_CAMERA_ROLL_MAX,
  WEBGL3D_CAMERA_ROLL_MIN,
  WEBGL3D_MAX_CAMERA_KEYFRAMES,
  WEBGL3D_MAX_CAMERA_WAYPOINTS,
  WEBGL3D_MAX_WORLD_ANCHORS,
  WEBGL3D_MIN_PATH_CURVE_LENGTH,
  WEBGL3D_SAFE_ZONE_X_MAX,
  WEBGL3D_SAFE_ZONE_X_MIN,
  WEBGL3D_SAFE_ZONE_Y_MAX,
  WEBGL3D_SAFE_ZONE_Y_MIN,
  buildRibbonPathStripBuffers,
  buildTerrainHeightmapBuffers,
  mulberry32,
  normalizeWebgl3dRibbonPathSpec,
  normalizeWebgl3dTerrainSpec,
  resolveRibbonSegmentCap,
  resolveTerrainSegmentCap,
  WEBGL3D_MAX_TERRAIN_CARVE_PATHS,
  WEBGL3D_MAX_TERRAIN_CARVE_POINTS,
  WEBGL3D_MAX_TERRAIN_COLOR_STOPS,
  WEBGL3D_MAX_TERRAIN_OCTAVES,
  WEBGL3D_MAX_TERRAIN_SIZE,
  WEBGL3D_RIBBON_SEG_BALANCED,
  WEBGL3D_RIBBON_SEG_DRAFT,
  WEBGL3D_RIBBON_SEG_MASTER,
  WEBGL3D_TERRAIN_SEG_BALANCED,
  WEBGL3D_TERRAIN_SEG_DRAFT,
  WEBGL3D_TERRAIN_SEG_MASTER,
  buildInstancePhaseSeeds,
  canReuseMountedSharedWorld,
  computeSharedWorldKey,
  evaluateInstanceMotionAtInto,
  normalizeWebgl3dCameraFar,
  normalizeWebgl3dCullDistance,
  normalizeWebgl3dInstanceMotion,
  normalizeWebgl3dLightOverrides,
  normalizeWebgl3dMeshOverridesBase,
  normalizeWebgl3dSharedWorld,
  WEBGL3D_BALANCED_MAX_INSTANCES_PER_MESH,
  WEBGL3D_CAMERA_FAR_DEFAULT,
  WEBGL3D_CAMERA_FAR_MAX,
  WEBGL3D_CAMERA_FAR_MIN,
  WEBGL3D_CULL_DIST_MAX,
  WEBGL3D_CULL_DIST_MIN,
  WEBGL3D_DRAFT_MAX_INSTANCES_PER_MESH,
  WEBGL3D_MAX_DELTA_MESHES,
  WEBGL3D_MAX_INSTANCES_PER_MESH,
  WEBGL3D_MAX_LIGHT_OVERRIDES,
  WEBGL3D_MAX_MESH_OVERRIDES,
  type InstanceMotionEvalOut,
  type MountedTerrainSampler,
  type NormalizedWebgl3dCameraDrift,
  type NormalizedWebgl3dCameraKeyframe,
  type NormalizedWebgl3dCameraPath,
  type NormalizedWebgl3dInstanceContactShadow,
  type NormalizedWebgl3dInstanceMotion,
  type NormalizedWebgl3dLightOverride,
  type NormalizedWebgl3dMeshOverrideBase,
  type NormalizedWebgl3dRibbonPathSpec,
  type NormalizedWebgl3dSharedWorld,
  type NormalizedWebgl3dTerrainCarve,
  type NormalizedWebgl3dTerrainColorStop,
  type NormalizedWebgl3dTerrainSpec,
  type NormalizedWebgl3dToneMapping,
  type NormalizedWebgl3dWorldAnchor,
  type ProjectedWorldAnchor,
  type RibbonStripBuffers,
  type TerrainHeightmapBuffers,
  type Webgl3dActiveCameraMode,
  type Webgl3dCameraDriftOut,
  type Webgl3dCameraDriftSpec,
  type Webgl3dCameraKeyframeSpec,
  type Webgl3dCameraPathEasing,
  type Webgl3dCameraPathEvalOut,
  type Webgl3dCameraPathSpec,
  type Webgl3dElevationColorStopSpec,
  type Webgl3dInstanceContactShadowSpec,
  type Webgl3dInstanceMotionMode,
  type Webgl3dInstanceMotionSpec,
  type Webgl3dLightOverrideSpec,
  type Webgl3dMeshOverrideRawSpec,
  type Webgl3dPathPointInput,
  type Webgl3dRibbonPathSpec,
  type Webgl3dSharedWorldSpec,
  type Webgl3dTerrainCarveSpec,
  type Webgl3dTerrainSpec,
  type Webgl3dToneMappingMode,
  type Webgl3dWorldAnchorSpec,
  resolveWebgl3dMoodPreset,
  isValidWebgl3dCameraPresetId,
  applyWebgl3dLodSegmentScale,
  evaluateWebgl3dCameraShake,
  isValidWebgl3dQualityMode,
  isValidWebgl3dShakePreset,
  normalizeWebgl3dBloom,
  normalizeWebgl3dCameraShake,
  normalizeWebgl3dQuality,
  resolveWebgl3dHybridSandwich,
  WEBGL3D_MAX_OUTLINE_MESHES,
  WEBGL3D_MAX_CANVAS_MAPS,
  WEBGL3D_MIN_CANVAS_TEX_SIZE,
  WEBGL3D_MAX_CANVAS_TEX_SIZE,
  WEBGL3D_MAX_EXTRUDE_POINTS,
  WEBGL3D_MAX_EXTRUDE_CURVE_SEGMENTS,
  WEBGL3D_MAX_TUBE_POINTS,
  WEBGL3D_MAX_TUBE_SEGMENTS,
  WEBGL3D_MAX_TUBE_RADIAL_SEGMENTS,
  WEBGL3D_MAX_GOD_RAYS,
  WEBGL3D_MAX_EMISSIVE_RIMS,
  WEBGL3D_MAX_BLOOM_GLOW_SPRITES,
  WEBGL3D_QUALITY_MODES,
  WEBGL3D_SHAKE_PRESETS,
  WEBGL3D_LAYER_ORDERS,
  WEBGL3D_DEPTH_MODES,
  WEBGL3D_MOOD_IDS,
  WEBGL3D_MOOD_PRESETS,
  WEBGL3D_CAMERA_PRESET_IDS,
  WEBGL3D_LIGHT_PULSE_MODES,
  WEBGL3D_VFX_MODES,
  type Webgl3dRuntimeErrorEntry,
  type Webgl3dRuntimeErrorScope,
  type Webgl3dModelAssetDef,
  type Webgl3dLightPulseSpec,
  type Webgl3dLightPulseMode,
  type NormalizedWebgl3dLightPulse,
  type Webgl3dContactShadowSpec,
  type NormalizedWebgl3dContactShadow,
  type Webgl3dGodRaysSpec,
  type NormalizedWebgl3dGodRays,
  type Webgl3dEnvironmentSpec,
  type NormalizedWebgl3dEnvironment,
  type Webgl3dEmissiveRimSpec,
  type NormalizedWebgl3dEmissiveRim,
  type Webgl3dCameraPresetId,
  type Webgl3dCameraPresetSpec,
  type NormalizedWebgl3dCameraPreset,
  type Webgl3dCameraPoseOut,
  type Webgl3dMoodId,
  type Webgl3dMoodPresetDefinition,
  type Webgl3dQualityMode,
  type NormalizedWebgl3dQualityProfile,
  type Webgl3dBloomSpec,
  type NormalizedWebgl3dBloom,
  type Webgl3dShakePreset,
  type Webgl3dCameraShakeSpec,
  type NormalizedWebgl3dCameraShake,
  type Webgl3dCameraShakeOut,
  type Webgl3dLayerOrder,
  type Webgl3dDepthMode,
  type NormalizedWebgl3dHybridSandwich,
  buildDeterministicParticleSeeds,
  evaluateParticlePositionsInPlace,
  evaluateWebgl3dExpressionDelta,
  evaluateWebgl3dFootLock,
  isValidWebgl3dExpressionPreset,
  isValidWebgl3dExpressionRole,
  isValidWebgl3dFootLockMode,
  isValidWebgl3dParticlePreset,
  normalizeWebgl3dExpressionTrack,
  normalizeWebgl3dFootLock,
  normalizeWebgl3dParticleSystems,
  normalizeWebgl3dTrailRibbon,
  WEBGL3D_EXPRESSION_PRESETS,
  WEBGL3D_EXPRESSION_ROLES,
  WEBGL3D_FOOTLOCK_MODES,
  WEBGL3D_MAX_EXPRESSION_KEYS,
  WEBGL3D_MAX_PARTICLES_PER_SYSTEM,
  WEBGL3D_MAX_PARTICLE_SYSTEMS,
  WEBGL3D_MAX_TRAIL_RIBBONS,
  WEBGL3D_MAX_TRAIL_SEGMENTS,
  WEBGL3D_PARTICLE_BLEND_MODES,
  WEBGL3D_PARTICLE_PRESETS,
  buildSharedParticlePuffTexture,
  type ParticleSystemBuildOptions,
  type NormalizedWebgl3dExpressionKey,
  type NormalizedWebgl3dExpressionTrack,
  type NormalizedWebgl3dFootLock,
  type NormalizedWebgl3dParticleSystem,
  type NormalizedWebgl3dTrailRibbon,
  type Webgl3dExpressionChannelDelta,
  type Webgl3dExpressionDeltaOut,
  type Webgl3dExpressionKey,
  type Webgl3dExpressionPreset,
  type Webgl3dExpressionRole,
  type Webgl3dExpressionTrackSpec,
  type Webgl3dFootLockMode,
  type Webgl3dFootLockOut,
  type Webgl3dFootLockSpec,
  type Webgl3dParticleBlendMode,
  type Webgl3dParticlePreset,
  type Webgl3dParticleSystemSpec,
  buildStaticMergeBucketKey,
  collectDynamicExcludedMeshIds,
  isMeshEligibleForStaticMerge,
  resolveWebgl3dMeshCap,
  resolveWebgl3dPostMergeDrawCap,
  WEBGL3D_BALANCED_MERGED_MAX_MESHES,
  WEBGL3D_BALANCED_POST_MERGE_DRAW_CAP,
  WEBGL3D_BASE_MAX_MESHES,
  WEBGL3D_DRAFT_POST_MERGE_DRAW_CAP,
  WEBGL3D_MASTER_MERGED_MAX_MESHES,
  WEBGL3D_MASTER_POST_MERGE_DRAW_CAP,
  WEBGL3D_MAX_ANIMATED_INSTANCED_MESHES,
  WEBGL3D_MAX_CANVAS_MAPS_GPU,
  WEBGL3D_MAX_INSTANCED_MESHES,
  WEBGL3D_MAX_LOGICAL_CANVAS_MAPS,
  WEBGL3D_MAX_MATERIALS_CAP,
  WEBGL3D_MAX_MERGE_BATCH_VERTICES,
  WEBGL3D_MAX_MERGE_GROUP_SIZE,
  type Webgl3dTrailRibbonSpec,
};

export const WEBGL3D_MAX_RESOLUTION_SCALE = 0.75;
export const WEBGL3D_MIN_RESOLUTION_SCALE = 0.4;
export const WEBGL3D_MAX_MESHES = WEBGL3D_BASE_MAX_MESHES;
export const WEBGL3D_MAX_LIGHTS = 6;
export const WEBGL3D_MAX_MATERIALS = WEBGL3D_MAX_MATERIALS_CAP;
export const WEBGL3D_MAX_RIG_DEPTH = 16;
export const WEBGL3D_MAX_KEYFRAMES_PER_MESH = 32;
export const WEBGL3D_MAX_NOISE_TEX_SIZE = 256;
export const WEBGL3D_MIN_NOISE_TEX_SIZE = 64;
export const WEBGL3D_MAX_MOTION_TRACKS = 6;
export const WEBGL3D_MAX_SPRING_NODES = 24;
export const WEBGL3D_MAX_WATER_SHADERS = 2;
export const WEBGL3D_MAX_WATER_SEGMENTS = 64;
export const WEBGL3D_MAX_AUDIO_REACTIVE_TRACKS = 4;
export const WEBGL3D_MAX_LATHE_POINTS = 32;
export const WEBGL3D_MAX_LATHE_SEGMENTS = 32;
export const WEBGL3D_MAX_CLOTH_SHADERS = 8;
export const WEBGL3D_MAX_CLOTH_SEGMENTS = 24;

export interface Webgl3dVec3 {
  x?: number;
  y?: number;
  z?: number;
}

export interface Webgl3dProceduralNoiseSpec {
  enabled?: boolean;
  type?: 'fbm' | 'grid' | 'stripes' | 'cells';
  seed?: number;
  size?: number;
  freq?: number;
  octaves?: number;
  repeat?: number | [number, number] | { x?: number; y?: number };
  albedoMap?: boolean;
  color?: string;
  secondaryColor?: string;
  contrast?: number;
  bumpMap?: boolean;
  bumpScale?: number;
  roughnessMap?: boolean;
  roughnessRange?: [number, number];
}

export interface Webgl3dMaterialSpec {
  id?: string;
  shaderMode?: 'pbr' | 'toon';
  toonSteps?: number;
  toonBands?: number[];
  canvasMap?: Webgl3dCanvasMapSpec;
  polygonOffset?: boolean;
  color?: string;
  roughness?: number;
  metalness?: number;
  clearCoat?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  sheen?: number;
  sheenColor?: string;
  sheenRoughness?: number;
  transmission?: number;
  thickness?: number;
  ior?: number;
  proceduralNoise?: boolean | Webgl3dProceduralNoiseSpec;
  displacementMap?: boolean | string | { seed?: number; scale?: number; frequency?: number };
  displacementScale?: number;
  emissive?: string;
  emissiveIntensity?: number;
  emissiveRim?: boolean | Webgl3dEmissiveRimSpec;
  rimLight?: boolean | Webgl3dEmissiveRimSpec;
  surfaceNoise?: boolean | Webgl3dSurfaceNoiseSpec;
  volumetricBeam?: boolean | Webgl3dVolumetricBeamSpec;
  vfxShader?: boolean | string | Webgl3dVfxShaderSpec;
  bloom?: boolean | Webgl3dBloomSpec;
  textureMaps?: Webgl3dTextureMapsSpec;
  fog?: boolean;
  opacity?: number;
  transparent?: boolean;
  wireframe?: boolean;
}

export interface Webgl3dMeshKeyframe extends BlueprintEasingOptions {
  t: number;
  position?: Webgl3dVec3 | [number, number, number];
  rotationDeg?: Webgl3dVec3 | [number, number, number];
  scale?: number | Webgl3dVec3 | [number, number, number];
  opacity?: number;
  color?: string;
  easing?: string;
}

export interface NormalizedWebgl3dKeyframe extends BlueprintEasingOptions {
  t: number;
  position?: [number, number, number];
  rotationRad?: [number, number, number];
  scale?: [number, number, number];
  opacity?: number;
  color?: string;
  easing?: string;
}

export interface Webgl3dProceduralMotionTrack {
  wave?: 'sin' | 'cos' | 'bounce' | 'triangle' | 'dampedNoise' | 'dampednoise';
  property?: 'position' | 'rotationDeg' | 'scale';
  axis?: 'x' | 'y' | 'z';
  amp?: number | Webgl3dVec3 | [number, number, number];
  freq?: number;
  phase?: number;
  phaseDeg?: number;
  offset?: number | Webgl3dVec3 | [number, number, number];
}

export interface NormalizedWebgl3dMotionTrack {
  wave: 'sin' | 'cos' | 'bounce' | 'triangle' | 'dampedNoise';
  property: 'position' | 'rotationRad' | 'scale';
  amp: [number, number, number];
  freq: number;
  phaseRad: number;
  offset: [number, number, number];
}

export interface Webgl3dSpringFollowSpec {
  enabled?: boolean;
  lagSec?: number;
  stiffness?: number;
  damping?: number;
  maxAngleDeg?: number;
  maxOffset?: number;
  gravity?: number;
  axes?: [number, number, number] | Webgl3dVec3;
}

export interface NormalizedWebgl3dSpringFollow {
  enabled: boolean;
  lagSec: number;
  stiffness: number;
  damping: number;
  maxAngleRad: number;
  maxOffset: number;
  gravity: number;
  axes: [number, number, number];
}

export interface Webgl3dWaterShaderSpec {
  enabled?: boolean;
  waveFreq?: number;
  waveAmp?: number;
  speed?: number;
  baseColor?: string;
  deepColor?: string;
  highlightColor?: string;
  reflectivity?: number;
  opacity?: number;
  segments?: number;
  fresnelPower?: number;
  foamWidth?: number;
  foamColor?: string;
  flowSpeed?: number;
  flowDir?: [number, number];
  waveHeight?: number;
}

export interface NormalizedWebgl3dWaterShader {
  enabled: boolean;
  waveFreq: number;
  waveAmp: number;
  speed: number;
  baseColor: string;
  deepColor: string;
  highlightColor: string;
  reflectivity: number;
  opacity: number;
  segments: number;
  fresnelPower: number | null;
  foamWidth: number;
  foamColor: string;
  flowSpeed: number;
  flowDir: [number, number];
  waveHeight: number | null;
}

export interface Webgl3dAudioReactiveTrack {
  target?: 'scaleY' | 'scaleX' | 'scaleZ' | 'scale' | 'positionY' | 'rotationX' | 'emissiveIntensity';
  source?: 'energy' | 'openness' | 'width';
  amp?: number;
  min?: number;
  max?: number;
  offset?: number;
}

export interface NormalizedWebgl3dAudioReactiveTrack {
  target: 'scaleY' | 'scaleX' | 'scaleZ' | 'scale' | 'positionY' | 'rotationX' | 'emissiveIntensity';
  source: 'energy' | 'openness' | 'width';
  amp: number;
  min: number | null;
  max: number | null;
  offset: number;
}

export interface Webgl3dBlinkSpec {
  enabled?: boolean;
  intervalSec?: number;
  durationSec?: number;
  phaseSec?: number;
  minScaleY?: number;
}

export interface NormalizedWebgl3dBlink {
  enabled: boolean;
  intervalSec: number;
  durationSec: number;
  phaseSec: number;
  minScaleY: number;
}

export interface Webgl3dClothWaveSpec {
  enabled?: boolean;
  amp?: number;
  freq?: number;
  speed?: number;
  pinEdge?: 'top' | 'bottom' | 'left' | 'right' | 'center' | 'none';
  axis?: 'x' | 'y' | 'z';
  segments?: number;
}

export interface NormalizedWebgl3dClothWave {
  enabled: boolean;
  amp: number;
  freq: number;
  speed: number;
  pinEdge: 'top' | 'bottom' | 'left' | 'right' | 'center' | 'none';
  axis: 'x' | 'y' | 'z';
  segments: number;
}

export interface Webgl3dMeshSpec {
  id?: string;
  parentId?: string;
  pivotOffset?: Webgl3dVec3 | [number, number, number];
  kind?: 'mesh' | 'group';
  geometry?: 'box' | 'sphere' | 'plane' | 'cylinder' | 'cone' | 'torus' | 'icosahedron' | 'capsule' | 'lathe' | 'extrude' | 'tube' | 'terrain' | 'ribbonPath';
  size?: number | [number, number, number];
  width?: number;
  height?: number;
  depth?: number;
  segments?: number;
  radius?: number;
  radiusTop?: number;
  radiusBottom?: number;
  length?: number;
  tube?: number;
  points?: Array<[number, number] | { x?: number; y?: number; r?: number }>;
  smooth?: boolean;
  weldNormals?: boolean;
  phiStartDeg?: number;
  phiLengthDeg?: number;
  outline?:
    | Array<[number, number] | { x?: number; y?: number }>
    | boolean
    | Webgl3dOutlineSpec;
  outlinePoints?: Array<[number, number] | { x?: number; y?: number }>;
  path2d?: string;
  holes?: Array<string | Array<[number, number] | { x?: number; y?: number }>>;
  outlineStyle?: boolean | Webgl3dOutlineSpec;
  position?: Webgl3dVec3 | [number, number, number];
  rotationDeg?: Webgl3dVec3 | [number, number, number];
  scale?: number | Webgl3dVec3 | [number, number, number];
  materialId?: string;
  material?: Webgl3dMaterialSpec;
  spinDegPerSec?: Webgl3dVec3 | [number, number, number];
  proceduralMotion?: Webgl3dProceduralMotionTrack | Webgl3dProceduralMotionTrack[];
  springFollow?: boolean | Webgl3dSpringFollowSpec;
  waterShader?: boolean | Webgl3dWaterShaderSpec;
  audioReactive?: Webgl3dAudioReactiveTrack | Webgl3dAudioReactiveTrack[];
  audioDrive?: Webgl3dAudioDriveSpec | Webgl3dAudioDriveSpec[];
  physicsMotion?: boolean | Webgl3dPhysicsMotionSpec;
  blink?: boolean | Webgl3dBlinkSpec;
  clothWave?: boolean | Webgl3dClothWaveSpec;
  gazeTarget?: string | [number, number, number] | Webgl3dVec3 | Webgl3dGazeTargetSpec | boolean;
  maxYawDeg?: number;
  maxPitchDeg?: number;
  fog?: boolean;
  emissiveRim?: boolean | Webgl3dEmissiveRimSpec;
  rimLight?: boolean | Webgl3dEmissiveRimSpec;
  surfaceNoise?: boolean | Webgl3dSurfaceNoiseSpec;
  bloom?: boolean | Webgl3dBloomSpec;
  trail?: boolean | Webgl3dTrailRibbonSpec;
  footLock?: boolean | Webgl3dFootLockSpec;
  expressionRole?: Webgl3dExpressionRole | string;
  expressionTrack?: Webgl3dExpressionTrackSpec | Webgl3dExpressionKey[];
  keyframes?: Webgl3dMeshKeyframe[];
  instances?: Webgl3dInstancesInput;
  instanceMotion?: Webgl3dInstanceMotionSpec;
  cullDistance?: number;
  mergeGroup?: string;
  mergeStatic?: boolean;
  radiusStart?: number;
  radiusEnd?: number;
  radiusProfile?: Webgl3dTubeRadiusStopInput[];
  clipPlane?: boolean | Webgl3dClipPlaneSpec;
  clipPlanes?: Array<boolean | Webgl3dClipPlaneSpec>;
  clipExempt?: boolean;
  terrain?: Webgl3dTerrainSpec;
  heightScale?: number;
  baseHeight?: number;
  seed?: number;
  octaves?: number;
  frequency?: number;
  lacunarity?: number;
  persistence?: number;
  flatShading?: boolean;
  // Batch 8: Optional Local Asset Vault `.GLB` reference & generic customizers (default OFF)
  vaultAssetId?: string;
  animationClip?: GlbAnimationClipSpec;
  boneOverrides?: Record<string, GlbBoneOverrideSpec>;
  morphOverrides?: Record<string, GlbMorphOverrideInput>;
  materialOverrides?: Record<string, Record<string, unknown>>;
  hideNodes?: string[];
  attachToBone?: GlbAttachToBoneSpec[];
  nodeEffects?: Record<string, GlbNodeEffectSpec>;
  carvePath?: Webgl3dTerrainSpec['carvePath'];
  carveWidth?: number;
  carveDepth?: number;
  bankFalloff?: number;
  elevationColors?: Webgl3dElevationColorStopSpec[];
  microNoise?: boolean | Webgl3dTerrainMicroNoiseSpec;
  ribbonPath?: Webgl3dRibbonPathSpec;
  path?: Webgl3dPathPointInput[];
  bankOffset?: number;
  yOffset?: number;
  uvFlowScale?: number;
  closed?: boolean;
  tension?: number;
  tubularSegments?: number;
  snapToTerrain?: boolean;
  visible?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  renderOrder?: number;
}

export interface Webgl3dLightSpec {
  type?: 'ambient' | 'hemisphere' | 'directional' | 'point' | 'spot';
  color?: string;
  groundColor?: string;
  intensity?: number;
  position?: Webgl3dVec3 | [number, number, number];
  castShadow?: boolean;
  distance?: number;
  decay?: number;
  pulse?: boolean | Webgl3dLightPulseSpec;
  flicker?: boolean | Webgl3dLightFlickerSpec;
}

export interface Webgl3dPlanarReflectionSpec {
  enabled?: boolean;
  y?: number;
  width?: number;
  depth?: number;
  opacity?: number;
  tintColor?: string;
}

export interface Webgl3dMeshOverrideSpec extends Omit<Webgl3dMeshOverrideRawSpec, 'keyframes'> {
  keyframes?: Webgl3dMeshKeyframe[];
}

export interface NormalizedWebgl3dMeshOverrideEntry {
  meshId: string;
  position: [number, number, number] | null;
  rotationRad: [number, number, number] | null;
  scale: [number, number, number] | null;
  visible: boolean | null;
  hasKeyframes: boolean;
  keyframes: NormalizedWebgl3dKeyframe[];
}

export interface Webgl3dSkyCloudsSpec {
  enabled?: boolean;
  coverage?: number;
  speed?: number;
  scale?: number;
  color?: string;
  opacity?: number;
}

export interface Webgl3dHdriSkySpec {
  enabled?: boolean;
  topColor?: string;
  horizonColor?: string;
  bottomColor?: string;
  exposure?: number;
  envIntensity?: number;
  sunDir?: Webgl3dVec3 | [number, number, number];
  sunSize?: number;
  sunHalo?: number;
  sunColor?: string;
  starDensity?: number;
  clouds?: boolean | Webgl3dSkyCloudsSpec;
  generateEnvMap?: boolean;
}

export interface NormalizedWebgl3dSkyDome {
  enabled: boolean;
  sunDir: [number, number, number];
  sunSize: number;
  sunHalo: number;
  sunColor: string;
  starDensity: number;
  cloudsEnabled: boolean;
  cloudCoverage: number;
  cloudSpeed: number;
  cloudScale: number;
  cloudColor: string;
  cloudOpacity: number;
}

export interface Webgl3dSceneConfig {
  resolutionScale?: number;
  exportFullRes3d?: boolean;
  quality?: Webgl3dQualityMode | string | Webgl3dQualitySpec;
  mood?: Webgl3dMoodId | string;
  backgroundColor?: string;
  transparent?: boolean;
  mergeStatic?: boolean;
  layerOrder?: Webgl3dLayerOrder | string;
  depthMode?: Webgl3dDepthMode | string;
  toneMapping?: Webgl3dToneMappingMode | string;
  toneMappingExposure?: number;
  bloom?: boolean | Webgl3dBloomSpec;
  postProcess?: boolean | Webgl3dPostProcessSpec;
  camera?: {
    fov?: number;
    far?: number;
    position?: Webgl3dVec3 | [number, number, number];
    target?: Webgl3dVec3 | [number, number, number];
    preset?: Webgl3dCameraPresetId | string;
    targetMeshId?: string;
    lookAtMeshId?: string;
    dof?: boolean | Webgl3dDofSpec;
    impulse?: boolean | Webgl3dCameraImpulseSpec | Webgl3dCameraImpulseSpec[];
    shake?: boolean | string | Webgl3dCameraShakeSpec;
    path?: Webgl3dCameraPathSpec;
    lookAtPath?: Webgl3dPathPointInput[];
    keyframes?: Webgl3dCameraKeyframeSpec[];
    drift?: boolean | Webgl3dCameraDriftSpec;
  };
  sharedWorld?: boolean | string | Webgl3dSharedWorldSpec;
  deltaMeshes?: Webgl3dMeshSpec[];
  lightOverrides?: Webgl3dLightOverrideSpec[];
  meshOverrides?: Record<string, Webgl3dMeshOverrideSpec>;
  cameraPath?: Webgl3dCameraPathSpec;
  cameraKeyframes?: Webgl3dCameraKeyframeSpec[];
  cameraDrift?: boolean | Webgl3dCameraDriftSpec;
  worldAnchors?: Webgl3dWorldAnchorSpec[];
  cameraPreset?: Webgl3dCameraPresetId | string | Webgl3dCameraPresetSpec;
  cameraShake?: boolean | string | Webgl3dCameraShakeSpec;
  volumetricFog?:
    | boolean
    | {
        enabled?: boolean;
        color?: string;
        density?: number;
        near?: number;
        maxFog?: number;
        heightFalloff?: number;
        baseY?: number;
      };
  hdriSky?: boolean | string | Webgl3dHdriSkySpec;
  environment?: boolean | string | Webgl3dEnvironmentSpec;
  ibl?: boolean | string | Webgl3dEnvironmentSpec;
  contactShadow?: boolean | Webgl3dContactShadowSpec;
  godRays?: boolean | Webgl3dGodRaysSpec;
  planarReflection?: boolean | Webgl3dPlanarReflectionSpec;
  particles?: boolean | string | Webgl3dParticleSystemSpec | Array<boolean | string | Webgl3dParticleSystemSpec>;
  particles3d?: boolean | string | Webgl3dParticleSystemSpec | Array<boolean | string | Webgl3dParticleSystemSpec>;
  expressionTrack?: Webgl3dExpressionTrackSpec | Webgl3dExpressionKey[];
  clipPlane?: boolean | Webgl3dClipPlaneSpec;
  clipPlanes?: Array<boolean | Webgl3dClipPlaneSpec>;
  lazyDispose?: boolean | Webgl3dLazyDisposeSpec;
  shadowDistance?: number;
  materials?: Webgl3dMaterialSpec[];
  lights?: Webgl3dLightSpec[];
  meshes?: Webgl3dMeshSpec[];
}

export interface NormalizedWebgl3dConfig {
  resolutionScale: number;
  rawResolutionScale: number | null;
  exportFullRes3d: boolean;
  quality: NormalizedWebgl3dQualityProfile;
  moodId: Webgl3dMoodId | null;
  backgroundColor: string;
  transparent: boolean;
  mergeStatic: boolean;
  dynamicExcludedMeshIds: string[];
  toneMapping: NormalizedWebgl3dToneMapping;
  hybridSandwich: NormalizedWebgl3dHybridSandwich;
  bloom: NormalizedWebgl3dBloom;
  postProcess: NormalizedWebgl3dPostProcess;
  particles: NormalizedWebgl3dParticleSystem[];
  expressionTrack: NormalizedWebgl3dExpressionTrack;
  cameraFov: number;
  cameraFar: number;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  cameraPath: NormalizedWebgl3dCameraPath;
  cameraKeyframes: NormalizedWebgl3dCameraKeyframe[];
  worldAnchors: NormalizedWebgl3dWorldAnchor[];
  sharedWorld: NormalizedWebgl3dSharedWorld;
  deltaMeshes: Webgl3dMeshSpec[];
  meshOverrides: NormalizedWebgl3dMeshOverrideEntry[];
  cameraPreset: NormalizedWebgl3dCameraPreset;
  cameraShake: NormalizedWebgl3dCameraShake;
  cameraImpulses: NormalizedWebgl3dCameraImpulse[];
  cameraLookAtMeshId: string | null;
  fogEnabled: boolean;
  fogColor: string;
  fogDensity: number;
  fogNear: number;
  fogMax: number;
  fogHeightFalloff: number;
  fogBaseY: number;
  skyEnabled: boolean;
  skyTopColor: string;
  skyHorizonColor: string;
  skyBottomColor: string;
  skyExposure: number;
  hasExplicitSkyExposure: boolean;
  skyEnvIntensity: number | null;
  skyGenerateEnvMap: boolean | null;
  skyDome: NormalizedWebgl3dSkyDome;
  environment: NormalizedWebgl3dEnvironment;
  contactShadow: NormalizedWebgl3dContactShadow;
  godRays: NormalizedWebgl3dGodRays;
  planarReflection: {
    enabled: boolean;
    y: number;
    width: number;
    depth: number;
    opacity: number;
    tintColor: string;
  };
  materials: Webgl3dMaterialSpec[];
  lights: Webgl3dLightSpec[];
  hasExplicitLights: boolean;
  meshes: Webgl3dMeshSpec[];
  clipPlanes: NormalizedWebgl3dClipPlane[];
  lazyDispose: NormalizedWebgl3dLazyDispose;
  shadowDistance: number | null;
}

const HEX_6_RE = /^#[0-9a-fA-F]{6}$/;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function sanitizeHex(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && HEX_6_RE.test(raw.trim())) {
    return raw.trim().toUpperCase();
  }
  return fallback;
}

function toVec3Tuple(raw: unknown, fallback: [number, number, number]): [number, number, number] {
  if (Array.isArray(raw) && raw.length >= 3) {
    return [
      isFiniteNum(raw[0]) ? raw[0] : fallback[0],
      isFiniteNum(raw[1]) ? raw[1] : fallback[1],
      isFiniteNum(raw[2]) ? raw[2] : fallback[2],
    ];
  }
  if (raw && typeof raw === 'object') {
    const o = raw as Webgl3dVec3;
    return [
      isFiniteNum(o.x) ? o.x : fallback[0],
      isFiniteNum(o.y) ? o.y : fallback[1],
      isFiniteNum(o.z) ? o.z : fallback[2],
    ];
  }
  return fallback;
}

/**
 * Pure opt-in gate: returns `true` ONLY when a shot explicitly declares `engineLayer: "webgl_3d"`.
 * Legacy 2D/2.5D shots always return `false` with zero allocation.
 */
export function isWebgl3dShot(shot: unknown): boolean {
  if (!shot || typeof shot !== 'object') return false;
  const layer = (shot as { engineLayer?: unknown }).engineLayer;
  return typeof layer === 'string' && layer.trim().toLowerCase() === 'webgl_3d';
}

/**
 * Safely normalizes & clamps a raw JSON `webgl3d` / `scene3d` config with mobile export caps.
 */
export function normalizeWebgl3dConfig(
  raw: unknown,
  opts?: { isSoftwareGl?: boolean },
): NormalizedWebgl3dConfig {
  const cfg = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Webgl3dSceneConfig) : {};
  const mood = resolveWebgl3dMoodPreset(cfg.mood);

  const quality = normalizeWebgl3dQuality(cfg.quality);
  const mergeStatic = cfg.mergeStatic === true;
  const tierCaps = resolveWebgl3dTierCaps(
    quality.enabled ? quality.mode : null,
    mergeStatic,
    opts?.isSoftwareGl === true,
  );
  const resCap = quality.enabled ? tierCaps.resolutionScaleCap : WEBGL3D_MAX_RESOLUTION_SCALE;
  const rawResolutionScale = isFiniteNum(cfg.resolutionScale) ? cfg.resolutionScale : null;
  const exportFullRes3d = cfg.exportFullRes3d === true;
  const resolutionScale = clamp(
    rawResolutionScale !== null
      ? rawResolutionScale
      : Math.min(resCap, quality.enabled ? quality.resolutionScaleCap : resCap),
    WEBGL3D_MIN_RESOLUTION_SCALE,
    resCap,
  );
  const hybridSandwich = resolveWebgl3dHybridSandwich({ webgl3d: cfg });
  const bgExplicit = typeof cfg.backgroundColor === 'string' && HEX_6_RE.test(cfg.backgroundColor.trim());
  const backgroundColor = sanitizeHex(cfg.backgroundColor, mood ? mood.backgroundColor : '#0B1120');
  const transparent = cfg.transparent === true || hybridSandwich.forceTransparent3d;
  const toneMapping = normalizeWebgl3dToneMapping(cfg.toneMapping, cfg.toneMappingExposure);
  const bloom = normalizeWebgl3dBloom(cfg.bloom);
  const postProcess = normalizeWebgl3dPostProcess(cfg.postProcess, cfg.bloom, cfg.camera?.dof);

  const rawCameraPreset =
    cfg.cameraPreset !== undefined
      ? cfg.cameraPreset
      : cfg.camera?.preset !== undefined
        ? cfg.camera.preset
        : undefined;
  const cameraPreset = normalizeWebgl3dCameraPreset(rawCameraPreset, cfg.camera?.targetMeshId);
  const cameraShake = normalizeWebgl3dCameraShake(
    cfg.cameraShake !== undefined ? cfg.cameraShake : cfg.camera?.shake,
  );
  const cameraImpulses = normalizeWebgl3dCameraImpulses(cfg.camera?.impulse);
  const cameraLookAtMeshId = normalizeWebgl3dLookAtMeshId(cfg.camera);
  const defaultFov = cameraPreset.enabled && cameraPreset.fov !== null ? cameraPreset.fov : 45;
  const cameraFov = clamp(isFiniteNum(cfg.camera?.fov) ? cfg.camera!.fov! : defaultFov, 18, 95);
  const cameraFar = normalizeWebgl3dCameraFar(cfg.camera);
  const cameraPos = toVec3Tuple(cfg.camera?.position, [0, 2.4, 7.5]);
  const cameraTarget = toVec3Tuple(cfg.camera?.target, [0, 0.4, 0]);
  const cameraPath = normalizeWebgl3dCameraPath(
    cfg.cameraPath !== undefined ? cfg.cameraPath : cfg.camera?.path,
    cfg.camera?.lookAtPath,
    cfg.camera?.drift !== undefined ? cfg.camera.drift : cfg.cameraDrift,
  );
  const cameraKeyframes = normalizeWebgl3dCameraKeyframes(
    cfg.cameraKeyframes !== undefined ? cfg.cameraKeyframes : cfg.camera?.keyframes,
  );
  const worldAnchors = normalizeWebgl3dWorldAnchors(cfg.worldAnchors, tierCaps.maxWorldAnchors);
  const sharedWorld = normalizeWebgl3dSharedWorld(cfg.sharedWorld, cfg.lightOverrides);
  const rawSwObj =
    cfg.sharedWorld && typeof cfg.sharedWorld === 'object' && !Array.isArray(cfg.sharedWorld)
      ? (cfg.sharedWorld as Webgl3dSharedWorldSpec)
      : null;
  const rawSwDelta =
    rawSwObj && Array.isArray(rawSwObj.deltaMeshes)
      ? (rawSwObj.deltaMeshes as Webgl3dMeshSpec[])
      : [];
  const rawSwAdd =
    rawSwObj && Array.isArray(rawSwObj.addMeshes)
      ? (rawSwObj.addMeshes as Webgl3dMeshSpec[])
      : [];
  const rawDeltaMeshes = [
    ...(Array.isArray(cfg.deltaMeshes) ? cfg.deltaMeshes : rawSwDelta),
    ...rawSwAdd,
  ];
  const deltaMeshes = rawDeltaMeshes.slice(0, WEBGL3D_MAX_DELTA_MESHES);
  const baseMeshOverrides = normalizeWebgl3dMeshOverridesBase(
    cfg.meshOverrides,
    rawSwObj?.meshOverrides,
  );
  const meshOverrides: NormalizedWebgl3dMeshOverrideEntry[] = baseMeshOverrides.map((ov) => ({
    meshId: ov.meshId,
    position: ov.position,
    rotationRad: ov.rotationRad,
    scale: ov.scale,
    visible: ov.visible,
    hasKeyframes: ov.hasKeyframes,
    keyframes:
      ov.hasKeyframes && ov.rawKeyframes
        ? normalizeWebgl3dKeyframes(ov.rawKeyframes as ReadonlyArray<Webgl3dMeshKeyframe>)
        : [],
  }));

  const effectiveFogInput = resolveWithOverrides(
    mood?.volumetricFog as Record<string, any> | undefined,
    cfg.volumetricFog as boolean | Record<string, any> | undefined,
    { colorKeys: ['color'], numericKeys: ['density', 'near', 'maxFog', 'heightFalloff', 'baseY'] },
  );
  const fogObj = effectiveFogInput && typeof effectiveFogInput === 'object' ? effectiveFogInput : null;
  const fogEnabled =
    effectiveFogInput === true || (Boolean(fogObj) && fogObj!.enabled !== false);
  const fogColor = sanitizeHex(fogObj?.color, backgroundColor);
  const fogDensity = clamp(isFiniteNum(fogObj?.density) ? fogObj!.density! : 0.045, 0.002, 0.25);
  const fogNear = clamp(isFiniteNum(fogObj?.near) ? fogObj!.near! : 0, 0, 80);
  const fogMax = clamp(isFiniteNum(fogObj?.maxFog) ? fogObj!.maxFog! : 1, 0.02, 1);
  const fogHeightFalloff = clamp(isFiniteNum(fogObj?.heightFalloff) ? fogObj!.heightFalloff! : 0, 0, 2);
  const fogBaseY = clamp(isFiniteNum(fogObj?.baseY) ? fogObj!.baseY! : 0, -100, 100);

  const effectiveSkyInput =
    typeof cfg.hdriSky === 'string'
      ? cfg.hdriSky
      : resolveWithOverrides(
          mood?.hdriSky as Record<string, any> | undefined,
          cfg.hdriSky as boolean | Record<string, any> | undefined,
          {
            colorKeys: ['topColor', 'horizonColor', 'bottomColor', 'sunColor'],
            numericKeys: ['exposure', 'envIntensity', 'sunSize', 'sunHalo', 'starDensity'],
          },
        );
  const skyObj = effectiveSkyInput && typeof effectiveSkyInput === 'object' ? (effectiveSkyInput as Webgl3dHdriSkySpec) : null;
  const skyEnabled =
    effectiveSkyInput === true ||
    typeof effectiveSkyInput === 'string' ||
    (Boolean(skyObj) && skyObj!.enabled !== false);
  const skyTopColor = sanitizeHex(skyObj?.topColor, bgExplicit ? backgroundColor : '#1E293B');
  const skyHorizonColor = sanitizeHex(
    typeof effectiveSkyInput === 'string' ? effectiveSkyInput : skyObj?.horizonColor,
    bgExplicit ? backgroundColor : '#334155',
  );
  const skyBottomColor = sanitizeHex(skyObj?.bottomColor, bgExplicit ? backgroundColor : '#0F172A');
  const hasExplicitSkyExposure = isFiniteNum(skyObj?.exposure);
  const skyExposure = clamp(
    hasExplicitSkyExposure ? skyObj!.exposure! : mood ? mood.exposure : 0.95,
    0.3,
    2.0,
  );
  const skyEnvIntensity = isFiniteNum(skyObj?.envIntensity)
    ? clamp(skyObj!.envIntensity!, 0, 1.5)
    : null;
  const skyGenerateEnvMap =
    typeof skyObj?.generateEnvMap === 'boolean' ? skyObj.generateEnvMap : null;
  const skyDome = normalizeWebgl3dSkyDome(skyObj, skyEnabled);

  const rawEnvExplicit = cfg.environment !== undefined ? cfg.environment : cfg.ibl;
  const rawEnvInput =
    typeof rawEnvExplicit === 'string'
      ? rawEnvExplicit
      : resolveWithOverrides(
          mood?.environment as Record<string, any> | undefined,
          rawEnvExplicit as boolean | Record<string, any> | undefined,
          { numericKeys: ['intensity', 'blur'] },
        );
  const environment = normalizeWebgl3dEnvironment(
    rawEnvInput as boolean | string | Webgl3dEnvironmentSpec | undefined,
  );

  const effectiveContactShadow = resolveWithOverrides(
    mood?.contactShadow as Record<string, any> | undefined,
    cfg.contactShadow as boolean | Record<string, any> | undefined,
    { colorKeys: ['color'], numericKeys: ['x', 'y', 'z', 'radius', 'scaleX', 'scaleZ', 'opacity', 'softness'] },
  );
  const contactShadow = normalizeWebgl3dContactShadow(
    effectiveContactShadow as boolean | Webgl3dContactShadowSpec | undefined,
  );
  const effectiveGodRays = resolveWithOverrides(
    mood?.godRays as Record<string, any> | undefined,
    cfg.godRays as boolean | Webgl3dGodRaysSpec | undefined,
    { colorKeys: ['color'], numericKeys: ['count', 'opacity', 'width', 'length', 'angleDeg', 'spread', 'driftSpeed'] },
  );
  const godRays = normalizeWebgl3dGodRays(
    effectiveGodRays as boolean | Webgl3dGodRaysSpec | undefined,
  );

  const reflObj =
    cfg.planarReflection && typeof cfg.planarReflection === 'object' ? cfg.planarReflection : null;
  const planarReflection = {
    enabled: cfg.planarReflection === true || (Boolean(reflObj) && reflObj!.enabled !== false),
    y: isFiniteNum(reflObj?.y) ? reflObj!.y! : 0,
    width: clamp(isFiniteNum(reflObj?.width) ? reflObj!.width! : 24, 2, 120),
    depth: clamp(isFiniteNum(reflObj?.depth) ? reflObj!.depth! : 24, 2, 120),
    opacity: clamp(isFiniteNum(reflObj?.opacity) ? reflObj!.opacity! : 0.35, 0.05, 0.85),
    tintColor: sanitizeHex(reflObj?.tintColor, '#CBD5E1'),
  };

  const meshCap = tierCaps.maxMeshes;
  const dynamicExcludedMeshIds = Array.from(collectDynamicExcludedMeshIds(cfg, meshCap));

  const materials = Array.isArray(cfg.materials) ? cfg.materials.slice(0, tierCaps.maxMaterials) : [];
  const hasExplicitLights = Array.isArray(cfg.lights);
  const lights = hasExplicitLights
    ? cfg.lights!.slice(0, tierCaps.maxLights)
    : mood
      ? mood.lights.slice(0, tierCaps.maxLights)
      : [];
  const meshes = Array.isArray(cfg.meshes) ? cfg.meshes.slice(0, meshCap) : [];

  const particles = normalizeWebgl3dParticleSystems(
    cfg.particles !== undefined ? cfg.particles : cfg.particles3d,
    {
      maxSystems: tierCaps.maxParticleSystems,
      maxParticlesPerSystem: tierCaps.maxParticlesPerSystem,
    },
  );
  const expressionTrack = normalizeWebgl3dExpressionTrack(cfg.expressionTrack);
  const clipPlanes = normalizeWebgl3dClipPlanes(
    cfg.clipPlane,
    cfg.clipPlanes,
    WEBGL3D_MAX_SCENE_CLIP_PLANES,
  );
  const lazyDispose = normalizeWebgl3dLazyDispose(cfg.lazyDispose);
  const shadowDistance = normalizeWebgl3dCullDistance(cfg.shadowDistance);

  return {
    resolutionScale,
    rawResolutionScale,
    exportFullRes3d,
    quality,
    moodId: mood ? mood.id : null,
    backgroundColor,
    transparent,
    mergeStatic,
    dynamicExcludedMeshIds,
    toneMapping,
    hybridSandwich,
    bloom,
    postProcess,
    particles,
    expressionTrack,
    cameraFov,
    cameraFar,
    cameraPos,
    cameraTarget,
    cameraPath,
    cameraKeyframes,
    worldAnchors,
    sharedWorld,
    deltaMeshes,
    meshOverrides,
    cameraPreset,
    cameraShake,
    cameraImpulses,
    cameraLookAtMeshId,
    fogEnabled,
    fogColor,
    fogDensity,
    fogNear,
    fogMax,
    fogHeightFalloff,
    fogBaseY,
    skyEnabled,
    skyTopColor,
    skyHorizonColor,
    skyBottomColor,
    skyExposure,
    hasExplicitSkyExposure: hasExplicitSkyExposure || Boolean(mood),
    skyEnvIntensity,
    skyGenerateEnvMap,
    skyDome,
    environment,
    contactShadow,
    godRays,
    planarReflection,
    materials,
    lights,
    hasExplicitLights: hasExplicitLights || Boolean(mood),
    meshes,
    clipPlanes,
    lazyDispose,
    shadowDistance,
  };
}

export function normalizeWebgl3dSkyDome(
  skyObj: Webgl3dHdriSkySpec | null | undefined,
  skyEnabled: boolean,
): NormalizedWebgl3dSkyDome {
  const defaultDir: [number, number, number] = [0.45, 0.35, -0.82];
  const rawSunDir = toVec3Tuple(skyObj?.sunDir, defaultDir);
  const len = Math.hypot(rawSunDir[0], rawSunDir[1], rawSunDir[2]);
  const sunDir: [number, number, number] =
    len > 1e-4
      ? [rawSunDir[0] / len, rawSunDir[1] / len, rawSunDir[2] / len]
      : [defaultDir[0] / Math.hypot(...defaultDir), defaultDir[1] / Math.hypot(...defaultDir), defaultDir[2] / Math.hypot(...defaultDir)];

  const hasSunSpec = Boolean(
    skyObj &&
      (skyObj.sunDir !== undefined ||
        isFiniteNum(skyObj.sunSize) ||
        isFiniteNum(skyObj.sunHalo) ||
        (typeof skyObj.sunColor === 'string' && HEX_6_RE.test(skyObj.sunColor.trim()))),
  );
  const sunSize = hasSunSpec
    ? clamp(pickNumericOverride(skyObj?.sunSize, 0.045, 0.045), 0, 0.35)
    : 0;
  const sunHalo = hasSunSpec
    ? clamp(pickNumericOverride(skyObj?.sunHalo, 0.55, 0.55), 0, 1)
    : 0;
  const sunColor = sanitizeHex(skyObj?.sunColor, '#FFF4D6');
  const starDensity = clamp(pickNumericOverride(skyObj?.starDensity, 0, 0), 0, 1);

  const rawClouds = skyObj?.clouds;
  const cloudsObj =
    rawClouds && typeof rawClouds === 'object' && !Array.isArray(rawClouds)
      ? (rawClouds as Webgl3dSkyCloudsSpec)
      : null;
  const cloudsEnabled =
    skyEnabled &&
    (rawClouds === true || (Boolean(cloudsObj) && cloudsObj!.enabled !== false));

  const enabled = Boolean(
    skyEnabled && (hasSunSpec || starDensity > 0 || cloudsEnabled),
  );

  return {
    enabled,
    sunDir,
    sunSize,
    sunHalo,
    sunColor,
    starDensity,
    cloudsEnabled,
    cloudCoverage: clamp(pickNumericOverride(cloudsObj?.coverage, 0.45, 0.45), 0, 1),
    cloudSpeed: clamp(pickNumericOverride(cloudsObj?.speed, 0.08, 0.08), -1, 1),
    cloudScale: clamp(pickNumericOverride(cloudsObj?.scale, 2.2, 2.2), 0.3, 12),
    cloudColor: sanitizeHex(cloudsObj?.color, '#FFFFFF'),
    cloudOpacity: clamp(pickNumericOverride(cloudsObj?.opacity, 0.72, 0.72), 0, 1),
  };
}

export interface Webgl3dParentResolution {
  /** Resolved parent mesh index in `meshes`, or `-1` when attached to root `scene`. */
  parentIndices: number[];
  /** Tree depth from root (`0` = root-level node, capped at `WEBGL3D_MAX_RIG_DEPTH`). */
  depths: number[];
  /** Indices whose requested `parentId` was missing/orphan, cyclic, self-parented, or exceeded max depth. */
  detachedToRoot: number[];
}

/**
 * Pure hierarchy validator for procedural 3D rigs:
 * - Resolves `parentId` -> index map.
 * - Detaches unknown/missing parents (orphans), self-parents, cycles, and chains exceeding
 *   `WEBGL3D_MAX_RIG_DEPTH` safely to root (`-1`).
 */
export function resolveWebgl3dParentLinks(
  meshes: ReadonlyArray<Pick<Webgl3dMeshSpec, 'id' | 'parentId'>>,
  maxDepth = WEBGL3D_MAX_RIG_DEPTH,
): Webgl3dParentResolution {
  const count = meshes.length;
  const idToIndex = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const rawId = meshes[i]?.id;
    if (typeof rawId === 'string') {
      const trimmed = rawId.trim();
      if (trimmed && !idToIndex.has(trimmed)) {
        idToIndex.set(trimmed, i);
      }
    }
  }

  const rawParents = new Array<number>(count).fill(-1);
  const detachedToRoot: number[] = [];

  for (let i = 0; i < count; i++) {
    const rawParentId = meshes[i]?.parentId;
    if (typeof rawParentId !== 'string' || !rawParentId.trim()) {
      rawParents[i] = -1;
      continue;
    }
    const pIdx = idToIndex.get(rawParentId.trim());
    if (pIdx === undefined || pIdx === i) {
      rawParents[i] = -1;
      detachedToRoot.push(i);
    } else {
      rawParents[i] = pIdx;
    }
  }

  const parentIndices = rawParents.slice();
  const depths = new Array<number>(count).fill(0);
  const visited = new Set<number>();

  for (let i = 0; i < count; i++) {
    if (parentIndices[i] === -1) {
      depths[i] = 0;
      continue;
    }
    visited.clear();
    visited.add(i);
    let cur = parentIndices[i];
    let depth = 1;
    let invalid = false;

    while (cur !== -1) {
      if (visited.has(cur) || depth > maxDepth) {
        invalid = true;
        break;
      }
      visited.add(cur);
      const next = rawParents[cur];
      if (next === -1) break;
      cur = next;
      depth += 1;
    }

    if (invalid) {
      parentIndices[i] = -1;
      depths[i] = 0;
      if (!detachedToRoot.includes(i)) {
        detachedToRoot.push(i);
      }
    } else {
      depths[i] = depth;
    }
  }

  return { parentIndices, depths, detachedToRoot };
}

function normalizeScaleTuple(
  raw: unknown,
  fallback: [number, number, number],
): [number, number, number] {
  if (isFiniteNum(raw)) {
    const s = clamp(raw, 0.001, 100);
    return [s, s, s];
  }
  const tup = toVec3Tuple(raw, fallback);
  return [
    clamp(Math.abs(tup[0]) > 1e-4 ? tup[0] : fallback[0], -100, 100),
    clamp(Math.abs(tup[1]) > 1e-4 ? tup[1] : fallback[1], -100, 100),
    clamp(Math.abs(tup[2]) > 1e-4 ? tup[2] : fallback[2], -100, 100),
  ];
}

function normalizeKeyframeTime(raw: unknown): number | null {
  if (!isFiniteNum(raw)) return null;
  const val = raw > 1.0 && raw <= 100 ? raw / 100 : raw;
  return clamp(val, 0, 1);
}

/**
 * Normalizes, clamps, caps (`WEBGL3D_MAX_KEYFRAMES_PER_MESH`), and sorts per-mesh keyframes by `t`.
 */
export function normalizeWebgl3dKeyframes(
  raw: ReadonlyArray<Webgl3dMeshKeyframe> | undefined,
): NormalizedWebgl3dKeyframe[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const out: NormalizedWebgl3dKeyframe[] = [];
  const limit = Math.min(raw.length, WEBGL3D_MAX_KEYFRAMES_PER_MESH);
  for (let i = 0; i < limit; i++) {
    const kf = raw[i];
    if (!kf || typeof kf !== 'object') continue;
    const t = normalizeKeyframeTime(kf.t);
    if (t === null) continue;
    const entry: NormalizedWebgl3dKeyframe = { t };
    if (kf.position !== undefined) {
      entry.position = toVec3Tuple(kf.position, [0, 0, 0]);
    }
    if (kf.rotationDeg !== undefined) {
      const deg = toVec3Tuple(kf.rotationDeg, [0, 0, 0]);
      entry.rotationRad = [
        (deg[0] * Math.PI) / 180,
        (deg[1] * Math.PI) / 180,
        (deg[2] * Math.PI) / 180,
      ];
    }
    if (kf.scale !== undefined) {
      entry.scale = normalizeScaleTuple(kf.scale, [1, 1, 1]);
    }
    if (isFiniteNum(kf.opacity)) {
      entry.opacity = clamp(kf.opacity, 0, 1);
    }
    if (typeof kf.color === 'string' && kf.color.trim()) {
      entry.color = kf.color.trim();
    }
    if (typeof kf.easing === 'string' && kf.easing.trim()) {
      entry.easing = kf.easing.trim();
    }
    if (kf.cubicBezier !== undefined) {
      entry.cubicBezier = kf.cubicBezier;
    }
    if (kf.spring !== undefined) {
      entry.spring = kf.spring;
    }
    out.push(entry);
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

function applyNamedEasing(u: number, easingName?: string): number {
  const c = clamp(u, 0, 1);
  switch ((easingName || '').toLowerCase()) {
    case 'easein':
    case 'ease_in':
      return c * c;
    case 'easeout':
    case 'ease_out':
      return 1 - (1 - c) * (1 - c);
    case 'easeinout':
    case 'ease_in_out':
      return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
    case 'step':
      return c >= 1 ? 1 : 0;
    case 'linear':
    default:
      return c;
  }
}

export interface Webgl3dMeshKfBase {
  pos: [number, number, number];
  rotRad: [number, number, number];
  scale: [number, number, number];
  opacity: number;
  color: string;
}

export interface Webgl3dMeshKfOut {
  posX: number;
  posY: number;
  posZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  opacity: number;
  color: string;
}

/**
 * Pure, deterministic keyframe evaluator for 3D rig nodes.
 * Writes directly into optional `target` to allow zero-allocation per-frame evaluation inside render loops.
 */
export function evaluateWebgl3dMeshKeyframes(
  keyframes: ReadonlyArray<NormalizedWebgl3dKeyframe>,
  progress: number,
  base: Webgl3dMeshKfBase,
  target?: Webgl3dMeshKfOut,
): Webgl3dMeshKfOut {
  const out: Webgl3dMeshKfOut = target ?? {
    posX: base.pos[0],
    posY: base.pos[1],
    posZ: base.pos[2],
    rotX: base.rotRad[0],
    rotY: base.rotRad[1],
    rotZ: base.rotRad[2],
    scaleX: base.scale[0],
    scaleY: base.scale[1],
    scaleZ: base.scale[2],
    opacity: base.opacity,
    color: base.color,
  };

  if (keyframes.length === 0) {
    out.posX = base.pos[0];
    out.posY = base.pos[1];
    out.posZ = base.pos[2];
    out.rotX = base.rotRad[0];
    out.rotY = base.rotRad[1];
    out.rotZ = base.rotRad[2];
    out.scaleX = base.scale[0];
    out.scaleY = base.scale[1];
    out.scaleZ = base.scale[2];
    out.opacity = base.opacity;
    out.color = base.color;
    return out;
  }

  const p = clamp(isFiniteNum(progress) ? progress : 0, 0, 1);

  const sampleVec = (
    idx: number,
    pick: (kf: NormalizedWebgl3dKeyframe) => [number, number, number] | undefined,
    fallback: [number, number, number],
  ): [number, number, number] => {
    for (let j = idx; j >= 0; j--) {
      const v = pick(keyframes[j]);
      if (v) return v;
    }
    return fallback;
  };
  const sampleNum = (
    idx: number,
    pick: (kf: NormalizedWebgl3dKeyframe) => number | undefined,
    fallback: number,
  ): number => {
    for (let j = idx; j >= 0; j--) {
      const v = pick(keyframes[j]);
      if (v !== undefined) return v;
    }
    return fallback;
  };
  const sampleStr = (
    idx: number,
    pick: (kf: NormalizedWebgl3dKeyframe) => string | undefined,
    fallback: string,
  ): string => {
    for (let j = idx; j >= 0; j--) {
      const v = pick(keyframes[j]);
      if (v !== undefined) return v;
    }
    return fallback;
  };

  if (p <= keyframes[0].t || keyframes.length === 1) {
    const k0 = keyframes[0];
    const pos = k0.position ?? base.pos;
    const rot = k0.rotationRad ?? base.rotRad;
    const scl = k0.scale ?? base.scale;
    out.posX = pos[0];
    out.posY = pos[1];
    out.posZ = pos[2];
    out.rotX = rot[0];
    out.rotY = rot[1];
    out.rotZ = rot[2];
    out.scaleX = scl[0];
    out.scaleY = scl[1];
    out.scaleZ = scl[2];
    out.opacity = k0.opacity ?? base.opacity;
    out.color = k0.color ?? base.color;
    return out;
  }

  const lastIdx = keyframes.length - 1;
  if (p >= keyframes[lastIdx].t) {
    const pos = sampleVec(lastIdx, (k) => k.position, base.pos);
    const rot = sampleVec(lastIdx, (k) => k.rotationRad, base.rotRad);
    const scl = sampleVec(lastIdx, (k) => k.scale, base.scale);
    out.posX = pos[0];
    out.posY = pos[1];
    out.posZ = pos[2];
    out.rotX = rot[0];
    out.rotY = rot[1];
    out.rotZ = rot[2];
    out.scaleX = scl[0];
    out.scaleY = scl[1];
    out.scaleZ = scl[2];
    out.opacity = sampleNum(lastIdx, (k) => k.opacity, base.opacity);
    out.color = sampleStr(lastIdx, (k) => k.color, base.color);
    return out;
  }

  let aIdx = 0;
  for (let i = 0; i < lastIdx; i++) {
    if (p >= keyframes[i].t && p <= keyframes[i + 1].t) {
      aIdx = i;
      break;
    }
  }
  const bIdx = aIdx + 1;
  const kA = keyframes[aIdx];
  const kB = keyframes[bIdx];
  const span = Math.max(1e-6, kB.t - kA.t);
  const rawU = clamp((p - kA.t) / span, 0, 1);
  const customEased = evaluateCustomEasing(rawU, kB);
  const u = customEased !== undefined ? customEased : applyNamedEasing(rawU, kB.easing ?? kA.easing);

  const posA = sampleVec(aIdx, (k) => k.position, base.pos);
  const posB = kB.position ?? posA;
  out.posX = posA[0] + (posB[0] - posA[0]) * u;
  out.posY = posA[1] + (posB[1] - posA[1]) * u;
  out.posZ = posA[2] + (posB[2] - posA[2]) * u;

  const rotA = sampleVec(aIdx, (k) => k.rotationRad, base.rotRad);
  const rotB = kB.rotationRad ?? rotA;
  out.rotX = rotA[0] + (rotB[0] - rotA[0]) * u;
  out.rotY = rotA[1] + (rotB[1] - rotA[1]) * u;
  out.rotZ = rotA[2] + (rotB[2] - rotA[2]) * u;

  const sclA = sampleVec(aIdx, (k) => k.scale, base.scale);
  const sclB = kB.scale ?? sclA;
  out.scaleX = sclA[0] + (sclB[0] - sclA[0]) * u;
  out.scaleY = sclA[1] + (sclB[1] - sclA[1]) * u;
  out.scaleZ = sclA[2] + (sclB[2] - sclA[2]) * u;

  const opA = sampleNum(aIdx, (k) => k.opacity, base.opacity);
  const opB = kB.opacity ?? opA;
  out.opacity = clamp(opA + (opB - opA) * u, 0, 1);

  const colA = sampleStr(aIdx, (k) => k.color, base.color);
  const colB = kB.color ?? colA;
  out.color = colA === colB ? colA : interpolateCssColor(colA, colB, u);

  return out;
}

export interface NormalizedWebgl3dProceduralNoise {
  enabled: boolean;
  type: 'fbm' | 'grid' | 'stripes' | 'cells';
  seed: number;
  size: number;
  freq: number;
  octaves: number;
  repeat: [number, number];
  albedoMap: boolean;
  color: string;
  secondaryColor: string;
  contrast: number;
  bumpMap: boolean;
  bumpScale: number;
  roughnessMap: boolean;
  roughnessRange: [number, number];
}

function darkenHex(hex: string, factor: number): string {
  const clean = sanitizeHex(hex, '#CBD5E1').slice(1);
  const r = clamp(Math.round(parseInt(clean.slice(0, 2), 16) * factor), 0, 255);
  const g = clamp(Math.round(parseInt(clean.slice(2, 4), 16) * factor), 0, 255);
  const b = clamp(Math.round(parseInt(clean.slice(4, 6), 16) * factor), 0, 255);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}

export function normalizeWebgl3dProceduralNoise(
  raw: boolean | Webgl3dProceduralNoiseSpec | undefined,
  baseColor = '#CBD5E1',
  baseRoughness = 0.45,
): NormalizedWebgl3dProceduralNoise {
  const obj = raw && typeof raw === 'object' ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  const rawType = typeof obj?.type === 'string' ? obj.type.trim().toLowerCase() : 'fbm';
  const type: NormalizedWebgl3dProceduralNoise['type'] =
    rawType === 'grid' || rawType === 'stripes' || rawType === 'cells' || rawType === 'fbm'
      ? rawType
      : 'fbm';
  const rawSize = isFiniteNum(obj?.size) ? Math.round(obj!.size!) : 128;
  const size = clamp(rawSize, WEBGL3D_MIN_NOISE_TEX_SIZE, WEBGL3D_MAX_NOISE_TEX_SIZE);
  const freq = clamp(isFiniteNum(obj?.freq) ? obj!.freq! : 4, 0.5, 24);
  const octaves = clamp(isFiniteNum(obj?.octaves) ? Math.round(obj!.octaves!) : 3, 1, 4);
  const seed = isFiniteNum(obj?.seed) ? obj!.seed! : 1.7;
  let repX = 1;
  let repY = 1;
  if (isFiniteNum(obj?.repeat)) {
    repX = clamp(obj!.repeat, 0.25, 16);
    repY = repX;
  } else if (Array.isArray(obj?.repeat) && obj!.repeat.length >= 2) {
    repX = clamp(isFiniteNum(obj!.repeat[0]) ? obj!.repeat[0] : 1, 0.25, 16);
    repY = clamp(isFiniteNum(obj!.repeat[1]) ? obj!.repeat[1] : 1, 0.25, 16);
  } else if (obj?.repeat && typeof obj.repeat === 'object') {
    const rObj = obj.repeat as { x?: number; y?: number };
    repX = clamp(isFiniteNum(rObj.x) ? rObj.x : 1, 0.25, 16);
    repY = clamp(isFiniteNum(rObj.y) ? rObj.y : 1, 0.25, 16);
  }
  const color = sanitizeHex(obj?.color, sanitizeHex(baseColor, '#CBD5E1'));
  const secondaryColor = sanitizeHex(obj?.secondaryColor, darkenHex(color, 0.58));
  const contrast = clamp(isFiniteNum(obj?.contrast) ? obj!.contrast! : 0.35, 0, 1);
  const bumpScale = clamp(isFiniteNum(obj?.bumpScale) ? obj!.bumpScale! : 0.04, 0, 0.15);
  const r0 = Array.isArray(obj?.roughnessRange) && isFiniteNum(obj!.roughnessRange[0])
    ? clamp(obj!.roughnessRange[0], 0, 1)
    : clamp(baseRoughness - 0.18, 0.05, 1);
  const r1 = Array.isArray(obj?.roughnessRange) && isFiniteNum(obj!.roughnessRange[1])
    ? clamp(obj!.roughnessRange[1], 0, 1)
    : clamp(baseRoughness + 0.22, 0.05, 1);

  return {
    enabled,
    type,
    seed,
    size,
    freq,
    octaves,
    repeat: [repX, repY],
    albedoMap: obj?.albedoMap !== false,
    color,
    secondaryColor,
    contrast,
    bumpMap: obj?.bumpMap !== false,
    bumpScale,
    roughnessMap: obj?.roughnessMap !== false,
    roughnessRange: [Math.min(r0, r1), Math.max(r0, r1)],
  };
}

function hash2Periodic(ix: number, iy: number, period: number, seed: number): number {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  const n = Math.sin(px * 127.1 + py * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function sampleProceduralPatternValue(
  type: NormalizedWebgl3dProceduralNoise['type'],
  u: number,
  v: number,
  freq: number,
  seed: number,
  octaves = 3,
): number {
  if (type === 'stripes') {
    const ph = (u + v * 0.25) * freq * Math.PI * 2 + seed;
    return clamp(0.5 + 0.5 * Math.sin(ph), 0, 1);
  }
  if (type === 'grid') {
    const gx = Math.abs(((u * freq) % 1 + 1) % 1 - 0.5) * 2;
    const gy = Math.abs(((v * freq) % 1 + 1) % 1 - 0.5) * 2;
    const edge = Math.max(gx, gy);
    return edge > 0.84 ? 0.15 : 0.85 - edge * 0.22;
  }
  if (type === 'cells') {
    const period = Math.max(2, Math.round(freq));
    const sx = u * period;
    const sy = v * period;
    const cx = Math.floor(sx);
    const cy = Math.floor(sy);
    let minD2 = 9;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const rx = cx + ox + hash2Periodic(cx + ox, cy + oy, period, seed);
        const ry = cy + oy + hash2Periodic(cx + ox, cy + oy, period, seed + 19.3);
        const dx = rx - sx;
        const dy = ry - sy;
        const d2 = dx * dx + dy * dy;
        if (d2 < minD2) minD2 = d2;
      }
    }
    return clamp(1 - Math.sqrt(minD2) * 1.15, 0, 1);
  }
  // fbm seamless periodic value noise
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let oct = 0; oct < octaves; oct++) {
    const p = Math.max(2, Math.round(freq * Math.pow(2, oct)));
    const sx = u * p;
    const sy = v * p;
    const x0 = Math.floor(sx);
    const y0 = Math.floor(sy);
    const tx = sx - x0;
    const ty = sy - y0;
    const ux = tx * tx * (3 - 2 * tx);
    const uy = ty * ty * (3 - 2 * ty);
    const a = hash2Periodic(x0, y0, p, seed + oct * 11.1);
    const b = hash2Periodic(x0 + 1, y0, p, seed + oct * 11.1);
    const c = hash2Periodic(x0, y0 + 1, p, seed + oct * 11.1);
    const d = hash2Periodic(x0 + 1, y0 + 1, p, seed + oct * 11.1);
    const n = a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    sum += n * amp;
    norm += amp;
    amp *= 0.5;
  }
  return norm > 0 ? clamp(sum / norm, 0, 1) : 0.5;
}

function resolveAxisVec3(
  raw: number | Webgl3dVec3 | [number, number, number] | undefined,
  axis: 'x' | 'y' | 'z' | undefined,
  minV: number,
  maxV: number,
  defaultNum: number,
): [number, number, number] {
  if (isFiniteNum(raw)) {
    const c = clamp(raw, minV, maxV);
    if (axis === 'x') return [c, 0, 0];
    if (axis === 'y') return [0, c, 0];
    if (axis === 'z') return [0, 0, c];
    return [c, c, c];
  }
  if (raw && typeof raw === 'object') {
    const tup = toVec3Tuple(raw, [defaultNum, defaultNum, defaultNum]);
    return [clamp(tup[0], minV, maxV), clamp(tup[1], minV, maxV), clamp(tup[2], minV, maxV)];
  }
  if (axis === 'x') return [defaultNum, 0, 0];
  if (axis === 'y') return [0, defaultNum, 0];
  if (axis === 'z') return [0, 0, defaultNum];
  return [0, 0, 0];
}

export function normalizeWebgl3dProceduralMotion(
  raw: Webgl3dProceduralMotionTrack | Webgl3dProceduralMotionTrack[] | undefined,
): NormalizedWebgl3dMotionTrack[] {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const out: NormalizedWebgl3dMotionTrack[] = [];
  const limit = Math.min(list.length, WEBGL3D_MAX_MOTION_TRACKS);
  for (let i = 0; i < limit; i++) {
    const tr = list[i];
    if (!tr || typeof tr !== 'object') continue;
    const rawWave = String(tr.wave || 'sin').trim().toLowerCase();
    const wave: NormalizedWebgl3dMotionTrack['wave'] =
      rawWave === 'cos' || rawWave === 'bounce' || rawWave === 'triangle'
        ? rawWave
        : rawWave === 'dampednoise' || rawWave === 'damped_noise' || rawWave === 'noise'
          ? 'dampedNoise'
          : 'sin';
    const rawProp = String(tr.property || 'position').trim().toLowerCase();
    const axis = tr.axis === 'x' || tr.axis === 'y' || tr.axis === 'z' ? tr.axis : undefined;
    const property: NormalizedWebgl3dMotionTrack['property'] =
      rawProp === 'rotationdeg' || rawProp === 'rotation' || rawProp === 'rot'
        ? 'rotationRad'
        : rawProp === 'scale'
          ? 'scale'
          : 'position';
    const freq = clamp(isFiniteNum(tr.freq) ? tr.freq : 1, 0, 12);
    const phaseRad = isFiniteNum(tr.phaseDeg)
      ? (tr.phaseDeg * Math.PI) / 180
      : isFiniteNum(tr.phase)
        ? tr.phase
        : 0;
    if (property === 'rotationRad') {
      const degAmp = resolveAxisVec3(tr.amp, axis, -180, 180, 15);
      const degOff = resolveAxisVec3(tr.offset, axis, -180, 180, 0);
      out.push({
        wave,
        property,
        amp: [(degAmp[0] * Math.PI) / 180, (degAmp[1] * Math.PI) / 180, (degAmp[2] * Math.PI) / 180],
        freq,
        phaseRad,
        offset: [(degOff[0] * Math.PI) / 180, (degOff[1] * Math.PI) / 180, (degOff[2] * Math.PI) / 180],
      });
    } else if (property === 'scale') {
      const amp = resolveAxisVec3(tr.amp, axis, -2, 2, 0.1);
      const offset = resolveAxisVec3(tr.offset, axis, -2, 2, 0);
      out.push({ wave, property, amp, freq, phaseRad, offset });
    } else {
      const amp = resolveAxisVec3(tr.amp, axis, -20, 20, 0.25);
      const offset = resolveAxisVec3(tr.offset, axis, -20, 20, 0);
      out.push({ wave, property, amp, freq, phaseRad, offset });
    }
  }
  return out;
}

export interface Webgl3dMotionEvalOut {
  posX: number;
  posY: number;
  posZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scaleAddX: number;
  scaleAddY: number;
  scaleAddZ: number;
}

export function evaluateWebgl3dProceduralMotion(
  tracks: ReadonlyArray<NormalizedWebgl3dMotionTrack>,
  timeSec: number,
  target?: Webgl3dMotionEvalOut,
): Webgl3dMotionEvalOut {
  const out: Webgl3dMotionEvalOut = target ?? {
    posX: 0,
    posY: 0,
    posZ: 0,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    scaleAddX: 0,
    scaleAddY: 0,
    scaleAddZ: 0,
  };
  out.posX = 0;
  out.posY = 0;
  out.posZ = 0;
  out.rotX = 0;
  out.rotY = 0;
  out.rotZ = 0;
  out.scaleAddX = 0;
  out.scaleAddY = 0;
  out.scaleAddZ = 0;
  if (tracks.length === 0) return out;

  const t = isFiniteNum(timeSec) ? timeSec : 0;
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i];
    const theta = t * tr.freq * Math.PI * 2 + tr.phaseRad;
    let w = 0;
    switch (tr.wave) {
      case 'cos':
        w = Math.cos(theta);
        break;
      case 'bounce':
        w = Math.abs(Math.sin(theta));
        break;
      case 'triangle': {
        const cyc = theta / (Math.PI * 2);
        w = 1 - 4 * Math.abs(Math.round(cyc - 0.25) - (cyc - 0.25));
        break;
      }
      case 'dampedNoise':
        w = evaluateDampedNoise1D(t, tr.freq, tr.phaseRad);
        break;
      case 'sin':
      default:
        w = Math.sin(theta);
        break;
    }
    if (tr.property === 'rotationRad') {
      out.rotX += tr.offset[0] + tr.amp[0] * w;
      out.rotY += tr.offset[1] + tr.amp[1] * w;
      out.rotZ += tr.offset[2] + tr.amp[2] * w;
    } else if (tr.property === 'scale') {
      out.scaleAddX += tr.offset[0] + tr.amp[0] * w;
      out.scaleAddY += tr.offset[1] + tr.amp[1] * w;
      out.scaleAddZ += tr.offset[2] + tr.amp[2] * w;
    } else {
      out.posX += tr.offset[0] + tr.amp[0] * w;
      out.posY += tr.offset[1] + tr.amp[1] * w;
      out.posZ += tr.offset[2] + tr.amp[2] * w;
    }
  }
  return out;
}

export function normalizeWebgl3dSpringFollow(
  raw: boolean | Webgl3dSpringFollowSpec | undefined,
): NormalizedWebgl3dSpringFollow {
  const obj = raw && typeof raw === 'object' ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  const lagSec = clamp(isFiniteNum(obj?.lagSec) ? obj!.lagSec! : 0.12, 0.02, 0.45);
  const stiffness = clamp(isFiniteNum(obj?.stiffness) ? obj!.stiffness! : 12, 1, 40);
  const damping = clamp(isFiniteNum(obj?.damping) ? obj!.damping! : 0.72, 0.1, 2.0);
  const maxAngleDeg = clamp(isFiniteNum(obj?.maxAngleDeg) ? obj!.maxAngleDeg! : 28, 0, 65);
  const maxOffset = clamp(isFiniteNum(obj?.maxOffset) ? obj!.maxOffset! : 0.35, 0, 2);
  const gravity = clamp(isFiniteNum(obj?.gravity) ? obj!.gravity! : 0, -2, 2);
  const rawAxes = toVec3Tuple(obj?.axes, [1, 1, 1]);
  return {
    enabled,
    lagSec,
    stiffness,
    damping,
    maxAngleRad: (maxAngleDeg * Math.PI) / 180,
    maxOffset,
    gravity,
    axes: [clamp(rawAxes[0], -2, 2), clamp(rawAxes[1], -2, 2), clamp(rawAxes[2], -2, 2)],
  };
}

export interface Webgl3dSpringOut {
  posX: number;
  posY: number;
  posZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
}

/**
 * Pure seek-deterministic secondary spring lag evaluator.
 * Uses bounded lookback velocity across the ancestor/driver transform so seeking or out-of-order
 * offline MP4 export yields identical hair/cloth/prop lag & overshoot with zero per-frame state drift.
 */
export function evaluateSpringFollowResponse(
  spec: NormalizedWebgl3dSpringFollow,
  velX: number,
  velY: number,
  velZ: number,
  yawVelRad: number,
  timeSec: number,
  target?: Webgl3dSpringOut,
): Webgl3dSpringOut {
  const out: Webgl3dSpringOut = target ?? {
    posX: 0,
    posY: 0,
    posZ: 0,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
  };
  if (!spec.enabled) {
    out.posX = 0;
    out.posY = 0;
    out.posZ = 0;
    out.rotX = 0;
    out.rotY = 0;
    out.rotZ = 0;
    return out;
  }
  const t = isFiniteNum(timeSec) ? timeSec : 0;
  const underdampedGain = Math.max(0, 1 - spec.damping * 0.55);
  const flutter = 1 + underdampedGain * 0.25 * Math.sin(t * spec.stiffness);
  const gain = spec.lagSec * flutter;
  out.posX = clamp(-velX * gain * 0.35, -spec.maxOffset, spec.maxOffset);
  out.posY = clamp(-velY * gain * 0.35 + spec.gravity * 0.12, -spec.maxOffset, spec.maxOffset);
  out.posZ = clamp(-velZ * gain * 0.35, -spec.maxOffset, spec.maxOffset);

  const rX = clamp(velZ * gain * 0.55 * spec.axes[0] + spec.gravity * 0.18, -spec.maxAngleRad, spec.maxAngleRad);
  const rY = clamp(-yawVelRad * gain * 0.55 * spec.axes[1], -spec.maxAngleRad, spec.maxAngleRad);
  const rZ = clamp(-velX * gain * 0.55 * spec.axes[2], -spec.maxAngleRad, spec.maxAngleRad);
  out.rotX = rX;
  out.rotY = rY;
  out.rotZ = rZ;
  return out;
}

export function normalizeWebgl3dWaterShader(
  raw: boolean | Webgl3dWaterShaderSpec | undefined,
): NormalizedWebgl3dWaterShader {
  const obj = raw && typeof raw === 'object' ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  const baseColor = sanitizeHex(obj?.baseColor, '#0E7490');
  return {
    enabled,
    waveFreq: clamp(isFiniteNum(obj?.waveFreq) ? obj!.waveFreq! : 3.5, 0.2, 16),
    waveAmp: clamp(isFiniteNum(obj?.waveAmp) ? obj!.waveAmp! : 0.08, 0, 1.5),
    speed: clamp(isFiniteNum(obj?.speed) ? obj!.speed! : 1.4, 0, 6),
    baseColor,
    deepColor: sanitizeHex(obj?.deepColor, darkenHex(baseColor, 0.38)),
    highlightColor: sanitizeHex(obj?.highlightColor, '#BAE6FD'),
    reflectivity: clamp(isFiniteNum(obj?.reflectivity) ? obj!.reflectivity! : 0.65, 0, 1),
    opacity: clamp(isFiniteNum(obj?.opacity) ? obj!.opacity! : 0.92, 0.1, 1),
    segments: clamp(isFiniteNum(obj?.segments) ? Math.round(obj!.segments!) : 48, 4, WEBGL3D_MAX_WATER_SEGMENTS),
    fresnelPower: isFiniteNum(obj?.fresnelPower) ? clamp(obj!.fresnelPower!, 0.5, 8) : null,
    foamWidth: clamp(pickNumericOverride(obj?.foamWidth, 0, 0), 0, 1),
    foamColor: sanitizeHex(obj?.foamColor, '#FFFFFF'),
    flowSpeed: clamp(pickNumericOverride(obj?.flowSpeed, 0, 0), -8, 8),
    flowDir: (() => {
      const fd = obj?.flowDir;
      if (Array.isArray(fd) && fd.length >= 2 && isFiniteNum(fd[0]) && isFiniteNum(fd[1])) {
        const mag = Math.hypot(fd[0], fd[1]);
        if (mag > 1e-4) return [fd[0] / mag, fd[1] / mag] as [number, number];
      }
      return [1, 0] as [number, number];
    })(),
    waveHeight: isFiniteNum(obj?.waveHeight) ? clamp(obj!.waveHeight!, 0, 2.5) : null,
  };
}

/**
 * Resolves material fog participation:
 * - Explicit `mesh.fog` or `material.fog` wins.
 * - Strongly self-luminous materials (`emissive !== '#000000' && emissiveIntensity >= 0.8`)
 *   automatically opt out of fog when `fog` is omitted so distant suns/glows aren't washed out.
 */
export function resolveWebgl3dMaterialFog(
  matSpec?: Pick<Webgl3dMaterialSpec, 'fog' | 'emissive' | 'emissiveIntensity'>,
  meshSpec?: Pick<Webgl3dMeshSpec, 'fog'>,
): boolean {
  if (typeof meshSpec?.fog === 'boolean') return meshSpec.fog;
  if (typeof matSpec?.fog === 'boolean') return matSpec.fog;
  const emissiveHex = sanitizeHex(matSpec?.emissive, '#000000');
  const emissiveIntensity = clamp(isFiniteNum(matSpec?.emissiveIntensity) ? matSpec!.emissiveIntensity! : 0, 0, 3);
  if (emissiveHex !== '#000000' && emissiveIntensity >= 0.8) {
    return false;
  }
  return true;
}

export interface Webgl3dTransmissionParams {
  isTransmissive: boolean;
  rawTransmission: number;
  effectiveTransmission: number;
  softwareGlassFallback: boolean;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  opacity: number;
  transparent: boolean;
  depthWrite: boolean;
  doubleSide: boolean;
  envMapIntensity: number;
  surfaceColor: string;
  attenuationColor: string;
  attenuationDistance: number;
}

/**
 * Resolves physically accurate PBR defaults for transmissive crystal/glass materials
 * and a translucent double-sided crystal fallback when running on software WebGL.
 */
export function resolveWebgl3dTransmissionParams(
  m: Webgl3dMaterialSpec,
  baseColorHex: string,
  isSoftwareGl: boolean,
): Webgl3dTransmissionParams {
  const rawTransmission = clamp(isFiniteNum(m.transmission) ? m.transmission : 0, 0, 1);
  const isTransmissive = rawTransmission > 0.01;
  const metalness = clamp(
    isFiniteNum(m.metalness) ? m.metalness : isTransmissive ? 0 : 0.2,
    0,
    1,
  );
  const roughness = clamp(
    isFiniteNum(m.roughness) ? m.roughness : isTransmissive ? 0.06 : 0.45,
    0,
    1,
  );
  const explicitClearcoat = isFiniteNum(m.clearcoat)
    ? m.clearcoat
    : isFiniteNum(m.clearCoat)
      ? m.clearCoat
      : undefined;
  const clearcoat = clamp(
    explicitClearcoat !== undefined ? explicitClearcoat : isTransmissive ? 0.9 : 0,
    0,
    1,
  );
  const clearcoatRoughness = clamp(
    isFiniteNum(m.clearcoatRoughness) ? m.clearcoatRoughness : isTransmissive ? 0.04 : 0.12,
    0,
    1,
  );
  const effectiveTransmission = isSoftwareGl ? 0 : rawTransmission;
  const softwareGlassFallback = Boolean(isSoftwareGl && isTransmissive);
  const baseOpacity = clamp(isFiniteNum(m.opacity) ? m.opacity : 1, 0.05, 1);
  const opacity = softwareGlassFallback
    ? Math.min(baseOpacity, clamp(0.54 - rawTransmission * 0.34, 0.18, 0.55))
    : baseOpacity;
  const transparent = softwareGlassFallback || m.transparent === true || opacity < 0.999;
  const surfaceColor = isTransmissive
    ? interpolateCssColor(
        baseColorHex,
        '#FFFFFF',
        softwareGlassFallback ? clamp(rawTransmission * 0.45, 0, 0.45) : clamp(rawTransmission * 0.65, 0, 0.65),
      )
    : baseColorHex;

  return {
    isTransmissive,
    rawTransmission,
    effectiveTransmission,
    softwareGlassFallback,
    metalness,
    roughness: softwareGlassFallback ? Math.min(roughness, 0.08) : roughness,
    clearcoat: softwareGlassFallback ? Math.max(clearcoat, 0.95) : clearcoat,
    clearcoatRoughness: softwareGlassFallback ? Math.min(clearcoatRoughness, 0.05) : clearcoatRoughness,
    opacity,
    transparent,
    depthWrite: !softwareGlassFallback,
    doubleSide: softwareGlassFallback,
    envMapIntensity: isTransmissive ? (isSoftwareGl ? 2.0 : 1.75) : 1.0,
    surfaceColor,
    attenuationColor: baseColorHex,
    attenuationDistance: 1.6,
  };
}

/**
 * Resolves at most ONE shadow-casting light index for mobile 60fps safety and single-shadow realism:
 * 1. If any shadow-capable light (`directional` | `spot` | `point` with `intensity > 0`) sets `castShadow: true`,
 *    picks the strongest explicit caster (first on ties).
 * 2. Otherwise, picks the strongest `'directional'` (or omitted type) light with `intensity > 0`
 *    whose `castShadow !== false` (first on ties).
 * 3. Returns `-1` when no light qualifies.
 */
export function resolveWebgl3dShadowLightIndices(
  lightSpecs: ReadonlyArray<Webgl3dLightSpec>,
  maxShadowLights = 1,
): number[] {
  const cap = Math.max(0, Math.round(maxShadowLights));
  if (cap === 0) return [];
  const explicit: Array<{ idx: number; intensity: number }> = [];
  const autoDir: Array<{ idx: number; intensity: number }> = [];

  for (let i = 0; i < lightSpecs.length; i++) {
    const ls = lightSpecs[i];
    if (!ls || typeof ls !== 'object') continue;
    const rawType = typeof ls.type === 'string' ? ls.type.trim().toLowerCase() : 'directional';
    if (rawType === 'ambient' || rawType === 'hemisphere') continue;
    const intensity = clamp(isFiniteNum(ls.intensity) ? ls.intensity : 1, 0, 12);
    if (intensity <= 0) continue;

    if (ls.castShadow === true) {
      explicit.push({ idx: i, intensity });
      continue;
    }

    if (ls.castShadow === false) continue;

    const isDirectional = rawType !== 'point' && rawType !== 'spot';
    if (isDirectional) {
      autoDir.push({ idx: i, intensity });
    }
  }

  explicit.sort((a, b) => b.intensity - a.intensity || a.idx - b.idx);
  autoDir.sort((a, b) => b.intensity - a.intensity || a.idx - b.idx);
  const picked: number[] = [];
  for (const item of explicit) {
    if (picked.length >= cap) break;
    picked.push(item.idx);
  }
  if (picked.length === 0) {
    for (const item of autoDir) {
      if (picked.length >= cap) break;
      picked.push(item.idx);
    }
  }
  return picked;
}

export function resolveWebgl3dShadowLightIndex(
  lightSpecs: ReadonlyArray<Webgl3dLightSpec>,
): number {
  const list = resolveWebgl3dShadowLightIndices(lightSpecs, 1);
  return list.length > 0 ? list[0] : -1;
}

export function normalizeWebgl3dAudioReactive(
  raw: Webgl3dAudioReactiveTrack | Webgl3dAudioReactiveTrack[] | undefined,
): NormalizedWebgl3dAudioReactiveTrack[] {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const out: NormalizedWebgl3dAudioReactiveTrack[] = [];
  const limit = Math.min(list.length, WEBGL3D_MAX_AUDIO_REACTIVE_TRACKS);
  for (let i = 0; i < limit; i++) {
    const tr = list[i];
    if (!tr || typeof tr !== 'object') continue;
    const rawTgt = typeof tr.target === 'string' ? tr.target.trim() : 'scaleY';
    const target: NormalizedWebgl3dAudioReactiveTrack['target'] =
      rawTgt === 'scaleX' ||
      rawTgt === 'scaleZ' ||
      rawTgt === 'scale' ||
      rawTgt === 'positionY' ||
      rawTgt === 'rotationX' ||
      rawTgt === 'emissiveIntensity'
        ? rawTgt
        : 'scaleY';
    const rawSrc = typeof tr.source === 'string' ? tr.source.trim().toLowerCase() : 'energy';
    const source: NormalizedWebgl3dAudioReactiveTrack['source'] =
      rawSrc === 'openness' || rawSrc === 'width' ? rawSrc : 'energy';
    const defaultAmp = target === 'rotationX' ? 18 : target === 'positionY' ? 0.12 : 0.65;
    const amp = clamp(isFiniteNum(tr.amp) ? tr.amp : defaultAmp, -90, 90);
    const offset = clamp(isFiniteNum(tr.offset) ? tr.offset : 0, -90, 90);
    const min = isFiniteNum(tr.min) ? tr.min : null;
    const max = isFiniteNum(tr.max) ? tr.max : null;
    out.push({ target, source, amp, min, max, offset });
  }
  return out;
}

export interface Webgl3dAudioReactiveOut {
  posYAdd: number;
  rotXAdd: number;
  scaleXMul: number;
  scaleYMul: number;
  scaleZMul: number;
  emissiveIntensity: number | null;
}

export function evaluateWebgl3dAudioReactive(
  tracks: ReadonlyArray<NormalizedWebgl3dAudioReactiveTrack>,
  audioLevel: number,
  baseEmissiveIntensity: number,
  target?: Webgl3dAudioReactiveOut,
  audioOpenness?: number,
  audioWidth?: number,
): Webgl3dAudioReactiveOut {
  const out: Webgl3dAudioReactiveOut = target ?? {
    posYAdd: 0,
    rotXAdd: 0,
    scaleXMul: 1,
    scaleYMul: 1,
    scaleZMul: 1,
    emissiveIntensity: null,
  };
  out.posYAdd = 0;
  out.rotXAdd = 0;
  out.scaleXMul = 1;
  out.scaleYMul = 1;
  out.scaleZMul = 1;
  out.emissiveIntensity = null;
  if (tracks.length === 0) return out;

  const energyLvl = clamp(isFiniteNum(audioLevel) ? audioLevel : 0, 0, 1);
  const openLvl = clamp(isFiniteNum(audioOpenness) ? audioOpenness : energyLvl, 0, 1);
  const widthLvl = clamp(isFiniteNum(audioWidth) ? audioWidth : energyLvl, 0, 1);
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i];
    const level = tr.source === 'openness' ? openLvl : tr.source === 'width' ? widthLvl : energyLvl;
    if (tr.target === 'positionY') {
      const lo = tr.min !== null ? tr.min : -5;
      const hi = tr.max !== null ? tr.max : 5;
      out.posYAdd += clamp(tr.offset + tr.amp * level, Math.min(lo, hi), Math.max(lo, hi));
    } else if (tr.target === 'rotationX') {
      const lo = tr.min !== null ? tr.min : -90;
      const hi = tr.max !== null ? tr.max : 90;
      const deg = clamp(tr.offset + tr.amp * level, Math.min(lo, hi), Math.max(lo, hi));
      out.rotXAdd += (deg * Math.PI) / 180;
    } else if (tr.target === 'emissiveIntensity') {
      const lo = tr.min !== null ? clamp(tr.min, 0, 3) : 0;
      const hi = tr.max !== null ? clamp(tr.max, 0, 3) : 3;
      out.emissiveIntensity = clamp(
        baseEmissiveIntensity + tr.offset + tr.amp * level,
        Math.min(lo, hi),
        Math.max(lo, hi),
      );
    } else {
      const lo = tr.min !== null ? clamp(tr.min, 0.05, 5) : 0.05;
      const hi = tr.max !== null ? clamp(tr.max, 0.05, 5) : 5;
      const mul = clamp(1 + tr.offset + tr.amp * level, Math.min(lo, hi), Math.max(lo, hi));
      if (tr.target === 'scaleX') out.scaleXMul *= mul;
      else if (tr.target === 'scaleZ') out.scaleZMul *= mul;
      else if (tr.target === 'scale') {
        out.scaleXMul *= mul;
        out.scaleYMul *= mul;
        out.scaleZMul *= mul;
      } else {
        out.scaleYMul *= mul;
      }
    }
  }
  return out;
}

export function normalizeWebgl3dBlink(
  raw: boolean | Webgl3dBlinkSpec | undefined,
): NormalizedWebgl3dBlink {
  const obj = raw && typeof raw === 'object' ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  return {
    enabled,
    intervalSec: clamp(isFiniteNum(obj?.intervalSec) ? obj!.intervalSec! : 3.5, 1.2, 10),
    durationSec: clamp(isFiniteNum(obj?.durationSec) ? obj!.durationSec! : 0.16, 0.08, 0.45),
    phaseSec: clamp(isFiniteNum(obj?.phaseSec) ? obj!.phaseSec! : 0, -10, 10),
    minScaleY: clamp(isFiniteNum(obj?.minScaleY) ? obj!.minScaleY! : 0.08, 0.04, 0.6),
  };
}

export function evaluateWebgl3dBlinkScaleY(
  spec: NormalizedWebgl3dBlink,
  timeSec: number,
): number {
  if (!spec.enabled) return 1;
  const t = isFiniteNum(timeSec) ? timeSec : 0;
  const cyclePos = (((t + spec.phaseSec) % spec.intervalSec) + spec.intervalSec) % spec.intervalSec;
  const start = Math.max(0, spec.intervalSec - spec.durationSec);
  if (cyclePos < start) return 1;
  const u = clamp((cyclePos - start) / Math.max(0.01, spec.durationSec), 0, 1);
  const closeAmt = 0.5 - 0.5 * Math.cos(u * Math.PI * 2);
  return 1 - (1 - spec.minScaleY) * closeAmt;
}

export function normalizeWebgl3dClothWave(
  raw: boolean | Webgl3dClothWaveSpec | undefined,
): NormalizedWebgl3dClothWave {
  const obj = raw && typeof raw === 'object' ? raw : null;
  const enabled = raw === true || (Boolean(obj) && obj!.enabled !== false);
  const rawPin = typeof obj?.pinEdge === 'string' ? obj.pinEdge.trim().toLowerCase() : 'top';
  const pinEdge: NormalizedWebgl3dClothWave['pinEdge'] =
    rawPin === 'bottom' || rawPin === 'left' || rawPin === 'right' || rawPin === 'center' || rawPin === 'none'
      ? rawPin
      : 'top';
  const rawAxis = typeof obj?.axis === 'string' ? obj.axis.trim().toLowerCase() : 'z';
  const axis: NormalizedWebgl3dClothWave['axis'] =
    rawAxis === 'x' || rawAxis === 'y' ? rawAxis : 'z';
  return {
    enabled,
    amp: clamp(isFiniteNum(obj?.amp) ? obj!.amp! : 0.12, 0, 0.6),
    freq: clamp(isFiniteNum(obj?.freq) ? obj!.freq! : 3.2, 0.5, 12),
    speed: clamp(isFiniteNum(obj?.speed) ? obj!.speed! : 2.4, 0, 8),
    pinEdge,
    axis,
    segments: clamp(isFiniteNum(obj?.segments) ? Math.round(obj!.segments!) : 12, 4, WEBGL3D_MAX_CLOTH_SEGMENTS),
  };
}

export function normalizeWebgl3dLathePoints(
  raw: Webgl3dMeshSpec['points'],
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  if (Array.isArray(raw)) {
    const limit = Math.min(raw.length, WEBGL3D_MAX_LATHE_POINTS);
    for (let i = 0; i < limit; i++) {
      const pt = raw[i];
      if (Array.isArray(pt) && pt.length >= 2 && isFiniteNum(pt[0]) && isFiniteNum(pt[1])) {
        out.push([clamp(pt[0], 0, 20), clamp(pt[1], -20, 20)]);
      } else if (pt && typeof pt === 'object') {
        const obj = pt as { x?: number; y?: number; r?: number };
        const r = isFiniteNum(obj.r) ? obj.r : isFiniteNum(obj.x) ? obj.x : NaN;
        const y = isFiniteNum(obj.y) ? obj.y : NaN;
        if (Number.isFinite(r) && Number.isFinite(y)) {
          out.push([clamp(r, 0, 20), clamp(y, -20, 20)]);
        }
      }
    }
  }
  if (out.length < 2) {
    return [
      [0.01, -0.6],
      [0.42, -0.4],
      [0.55, 0.0],
      [0.32, 0.45],
      [0.45, 0.6],
    ];
  }
  return out;
}

/**
 * Computes mobile-capped internal WebGL backing dimensions (<= 0.75x in preview/draft/software-GL,
 * or opt-in 1.0x offline export when `exportFullRes3d: true` on non-draft GPU renders).
 */
export function computeWebgl3dBackingSize(
  width: number,
  height: number,
  resolutionScale = WEBGL3D_MAX_RESOLUTION_SCALE,
  opts?: {
    isOfflineExport?: boolean;
    exportFullRes3d?: boolean;
    qualityMode?: string | null;
    isSoftwareGl?: boolean;
  },
): { width: number; height: number; scale: number } {
  const allowFullRes =
    opts?.isOfflineExport === true &&
    opts?.exportFullRes3d === true &&
    opts?.qualityMode !== 'draft' &&
    opts?.isSoftwareGl !== true;
  const maxScale = allowFullRes ? 1.0 : WEBGL3D_MAX_RESOLUTION_SCALE;
  const defaultScale = allowFullRes ? 1.0 : WEBGL3D_MAX_RESOLUTION_SCALE;
  const scale = clamp(
    isFiniteNum(resolutionScale) ? resolutionScale : defaultScale,
    WEBGL3D_MIN_RESOLUTION_SCALE,
    maxScale,
  );
  return {
    width: Math.max(64, Math.round(Math.max(1, width) * scale)),
    height: Math.max(64, Math.round(Math.max(1, height) * scale)),
    scale,
  };
}

// ---------------------------------------------------------------------------
// Lazy singleton Three.js runtime (loaded ONLY when engineLayer === "webgl_3d")
// ---------------------------------------------------------------------------

interface AnimatedWebgl3dNode {
  meshIndex: number;
  parentMeshIndex: number;
  pivotGroup: ThreeNS.Group;
  pivotOffset: [number, number, number];
  basePos: [number, number, number];
  baseRot: [number, number, number];
  baseScale: [number, number, number];
  spinRad: [number, number, number];
  hasSpin: boolean;
  keyframes: NormalizedWebgl3dKeyframe[];
  kfBase: Webgl3dMeshKfBase;
  kfScratch: Webgl3dMeshKfOut;
  motionTracks: NormalizedWebgl3dMotionTrack[];
  motionScratch: Webgl3dMotionEvalOut;
  springSpec: NormalizedWebgl3dSpringFollow;
  springScratch: Webgl3dSpringOut;
  audioTracks: NormalizedWebgl3dAudioReactiveTrack[];
  audioScratch: Webgl3dAudioReactiveOut;
  audioDriveTracks: NormalizedAudioDrive[];
  audioDriveScratch: AudioDriveEvalOut;
  physicsMotionSpec: NormalizedWebgl3dPhysicsMotion;
  physicsMotionScratch: Webgl3dPhysicsMotionOut;
  baseEmissiveIntensity: number;
  blinkSpec: NormalizedWebgl3dBlink;
  gazeSpec: NormalizedWebgl3dGaze;
  gazeTargetGroup: ThreeNS.Object3D | null;
  gazeScratch: Webgl3dGazeRotOut;
  footLockSpec: NormalizedWebgl3dFootLock;
  footLockScratch: Webgl3dFootLockOut;
  expressionTrack: NormalizedWebgl3dExpressionTrack | null;
  expressionRole: Webgl3dExpressionRole | null;
  expressionMeshId: string;
  expressionScratch: Webgl3dExpressionDeltaOut;
  trailHandle: TrailRibbonHandle | null;
  evalPos: [number, number, number];
  evalRot: [number, number, number];
  colorMaterial: (ThreeNS.MeshStandardMaterial | ThreeNS.MeshPhysicalMaterial | ThreeNS.MeshToonMaterial) | null;
  hasColorKeyframes: boolean;
  hasOpacityKeyframes: boolean;
  scratchColor: ThreeNS.Color | null;
  isInactiveOverride?: boolean;
}

interface AnimatedWebgl3dLight {
  light: ThreeNS.Light;
  baseIntensity: number;
  baseColorHex: string;
  pulse: NormalizedWebgl3dLightPulse;
  flicker: NormalizedWebgl3dLightFlicker;
  scratchColor: ThreeNS.Color;
}

interface BaseSceneLightEntry {
  light: ThreeNS.Light;
  baseIntensity: number;
  baseColorHex: string;
  baseGroundHex: string | null;
  basePos: [number, number, number] | null;
  animEntry: AnimatedWebgl3dLight | null;
}

interface BaseSceneMeshRecord {
  meshId: string;
  meshIndex: number;
  parentMeshIndex: number;
  pivotGroup: ThreeNS.Group;
  pivotOffset: [number, number, number];
  basePos: [number, number, number];
  baseRot: [number, number, number];
  baseScale: [number, number, number];
  baseVisible: boolean;
  cullNode: CullableWebgl3dNode | null;
  animNodeIndex: number | null;
  origKeyframes: NormalizedWebgl3dKeyframe[];
  origKfBase: Webgl3dMeshKfBase | null;
  overrideAnimNodeIndex: number | null;
}

export interface AnimatedInstancedMeshEntry {
  instMesh: ThreeNS.InstancedMesh;
  count: number;
  basePos: Float32Array;
  baseRot: Float32Array;
  baseScale: Float32Array;
  phaseSeeds: Float32Array;
  motion: NormalizedWebgl3dInstanceMotion;
  pathCurve: ThreeNS.CatmullRomCurve3 | null;
  shadowInstMesh?: ThreeNS.InstancedMesh | null;
  snapToTerrain?: boolean;
  defaultYOffset?: number;
  instanceYOffsets?: Float32Array | null;
  terrainSampler?: MountedTerrainSampler | null;
  worldPosX?: number;
  worldPosY?: number;
  worldPosZ?: number;
  worldScaleX?: number;
  worldScaleY?: number;
  worldScaleZ?: number;
  meshOffsetY?: number;
}

export interface CullableWebgl3dNode {
  object: ThreeNS.Object3D;
  cullDistSq: number;
  hiddenByOverride?: boolean;
}

export interface InstanceMotionScratch {
  pos: ThreeNS.Vector3;
  euler: ThreeNS.Euler;
  quat: ThreeNS.Quaternion;
  identityQuat: ThreeNS.Quaternion;
  scale: ThreeNS.Vector3;
  mat4: ThreeNS.Matrix4;
  tan: ThreeNS.Vector3;
  lookAt: ThreeNS.Vector3;
  forwardAxis: ThreeNS.Vector3;
  evalOut: InstanceMotionEvalOut;
}

export function createInstanceMotionScratch(THREE: typeof ThreeNS): InstanceMotionScratch {
  return {
    pos: new THREE.Vector3(),
    euler: new THREE.Euler(),
    quat: new THREE.Quaternion(),
    identityQuat: new THREE.Quaternion(),
    scale: new THREE.Vector3(),
    mat4: new THREE.Matrix4(),
    tan: new THREE.Vector3(),
    lookAt: new THREE.Vector3(),
    forwardAxis: new THREE.Vector3(0, 0, 1),
    evalOut: { posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0, pathU: 0 },
  };
}

export function buildAnimatedInstancedMeshEntry(
  THREE: typeof ThreeNS,
  instMesh: ThreeNS.InstancedMesh,
  normalizedInstances: ReadonlyArray<{
    p: [number, number, number];
    r: [number, number, number];
    s: [number, number, number];
    yOffset?: number;
  }>,
  motion: NormalizedWebgl3dInstanceMotion,
  phase8Opts?: {
    shadowInstMesh?: ThreeNS.InstancedMesh | null;
    snapToTerrain?: boolean;
    defaultYOffset?: number;
    terrainSampler?: MountedTerrainSampler | null;
    worldPos?: readonly [number, number, number];
    worldScale?: readonly [number, number, number];
    meshOffsetY?: number;
  },
): AnimatedInstancedMeshEntry {
  const count = normalizedInstances.length;
  const basePos = new Float32Array(count * 3);
  const baseRot = new Float32Array(count * 3);
  const baseScale = new Float32Array(count * 3);
  const defaultYOffset = phase8Opts?.defaultYOffset ?? 0;
  let hasAnyInstYOff = false;
  for (let i = 0; i < count; i++) {
    if (isFiniteNum(normalizedInstances[i].yOffset)) {
      hasAnyInstYOff = true;
      break;
    }
  }
  const instanceYOffsets = hasAnyInstYOff ? new Float32Array(count) : null;
  for (let i = 0; i < count; i++) {
    const inst = normalizedInstances[i];
    const o = i * 3;
    basePos[o] = inst.p[0];
    basePos[o + 1] = inst.p[1];
    basePos[o + 2] = inst.p[2];
    baseRot[o] = (inst.r[0] * Math.PI) / 180;
    baseRot[o + 1] = (inst.r[1] * Math.PI) / 180;
    baseRot[o + 2] = (inst.r[2] * Math.PI) / 180;
    baseScale[o] = inst.s[0];
    baseScale[o + 1] = inst.s[1];
    baseScale[o + 2] = inst.s[2];
    if (instanceYOffsets) {
      instanceYOffsets[i] = isFiniteNum(inst.yOffset) ? inst.yOffset! : defaultYOffset;
    }
  }
  const phaseSeeds = buildInstancePhaseSeeds(count, motion.seed);
  let pathCurve: ThreeNS.CatmullRomCurve3 | null = null;
  if (motion.pathFollow && motion.pathPoints.length >= 2) {
    const pts = motion.pathPoints.map((pt) => new THREE.Vector3(pt[0], pt[1], pt[2]));
    pathCurve = new THREE.CatmullRomCurve3(pts, motion.closed, 'catmullrom', motion.tension);
  }
  const wp = phase8Opts?.worldPos ?? [0, 0, 0];
  const ws = phase8Opts?.worldScale ?? [1, 1, 1];
  return {
    instMesh,
    count,
    basePos,
    baseRot,
    baseScale,
    phaseSeeds,
    motion,
    pathCurve,
    shadowInstMesh: phase8Opts?.shadowInstMesh ?? null,
    snapToTerrain: Boolean(phase8Opts?.snapToTerrain && phase8Opts?.terrainSampler),
    defaultYOffset,
    instanceYOffsets,
    terrainSampler: phase8Opts?.terrainSampler ?? null,
    worldPosX: wp[0],
    worldPosY: wp[1],
    worldPosZ: wp[2],
    worldScaleX: Math.abs(ws[0]) > 1e-4 ? ws[0] : 1,
    worldScaleY: Math.abs(ws[1]) > 1e-4 ? ws[1] : 1,
    worldScaleZ: Math.abs(ws[2]) > 1e-4 ? ws[2] : 1,
    meshOffsetY: phase8Opts?.meshOffsetY ?? 0,
  };
}

/**
 * Zero-alloc per-frame evaluator for animated `InstancedMesh` entries.
 * Leaves static `InstancedMesh` groups completely untouched (`entries.length === 0`).
 */
export function updateAnimatedInstancedMeshesInPlace(
  entries: ReadonlyArray<AnimatedInstancedMeshEntry>,
  globalSec: number,
  sceneProgress: number,
  scratch: InstanceMotionScratch,
): void {
  if (entries.length === 0) return;
  const { pos, euler, quat, identityQuat, scale, mat4, tan, forwardAxis, evalOut } = scratch;
  for (let ei = 0; ei < entries.length; ei++) {
    const entry = entries[ei];
    if (!entry.motion.enabled || entry.count <= 0) continue;
    const {
      instMesh,
      count,
      basePos,
      baseRot,
      baseScale,
      phaseSeeds,
      motion,
      pathCurve,
      shadowInstMesh,
    } = entry;
    const doTerrainSnap = Boolean(entry.snapToTerrain && entry.terrainSampler);
    const wpX = entry.worldPosX ?? 0;
    const wpY = entry.worldPosY ?? 0;
    const wpZ = entry.worldPosZ ?? 0;
    const wsX = entry.worldScaleX ?? 1;
    const wsY = entry.worldScaleY ?? 1;
    const wsZ = entry.worldScaleZ ?? 1;
    const mOffY = entry.meshOffsetY ?? 0;
    const defOffY = entry.defaultYOffset ?? 0;
    for (let ii = 0; ii < count; ii++) {
      const o = ii * 3;
      const ev = evaluateInstanceMotionAtInto(
        motion,
        basePos[o],
        basePos[o + 1],
        basePos[o + 2],
        baseRot[o],
        baseRot[o + 1],
        baseRot[o + 2],
        phaseSeeds[o],
        phaseSeeds[o + 1],
        globalSec,
        sceneProgress,
        evalOut,
      );
      if (pathCurve) {
        pathCurve.getPointAt(ev.pathU, pos);
        pos.y += ev.posY - basePos[o + 1];
        if (motion.alignToTangent) {
          pathCurve.getTangentAt(ev.pathU, tan);
          if (tan.lengthSq() > 1e-6) {
            tan.normalize();
            quat.setFromUnitVectors(forwardAxis, tan);
            euler.setFromQuaternion(quat, 'XYZ');
            euler.x += ev.rotX - baseRot[o];
            euler.y += ev.rotY - baseRot[o + 1];
            euler.z += ev.rotZ - baseRot[o + 2];
            quat.setFromEuler(euler);
          } else {
            euler.set(ev.rotX, ev.rotY, ev.rotZ);
            quat.setFromEuler(euler);
          }
        } else {
          euler.set(ev.rotX, ev.rotY, ev.rotZ);
          quat.setFromEuler(euler);
        }
      } else {
        pos.set(ev.posX, ev.posY, ev.posZ);
        euler.set(ev.rotX, ev.rotY, ev.rotZ);
        quat.setFromEuler(euler);
      }

      let groundLocalY = basePos[o + 1];
      if (doTerrainSnap && entry.terrainSampler) {
        const worldX = wpX + pos.x * wsX;
        const worldZ = wpZ + pos.z * wsZ;
        const rawGroundY = sampleMountedTerrainHeight(entry.terrainSampler, worldX, worldZ);
        groundLocalY = (rawGroundY - wpY) / wsY + mOffY;
        const instYOff = entry.instanceYOffsets ? entry.instanceYOffsets[ii] : defOffY;
        const bobDelta = ev.posY - basePos[o + 1];
        pos.y = groundLocalY + instYOff / wsY + bobDelta;
      }

      scale.set(baseScale[o], baseScale[o + 1], baseScale[o + 2]);
      mat4.compose(pos, quat, scale);
      instMesh.setMatrixAt(ii, mat4);

      if (shadowInstMesh) {
        pos.y = groundLocalY + 0.025 / wsY;
        scale.set(baseScale[o], 1, baseScale[o + 2]);
        mat4.compose(pos, identityQuat, scale);
        shadowInstMesh.setMatrixAt(ii, mat4);
      }
    }
    instMesh.instanceMatrix.needsUpdate = true;
    if (shadowInstMesh) {
      shadowInstMesh.instanceMatrix.needsUpdate = true;
    }
  }
}

/**
 * Zero-alloc per-mesh distance culling toggle (`mesh.visible = dist <= cullDistance`).
 */
export function evaluateCullDistancesInPlace(
  cameraPos: ThreeNS.Vector3,
  entries: ReadonlyArray<CullableWebgl3dNode>,
  scratchWorldPos: ThreeNS.Vector3,
): void {
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.hiddenByOverride) {
      entry.object.visible = false;
      continue;
    }
    entry.object.getWorldPosition(scratchWorldPos);
    entry.object.visible = scratchWorldPos.distanceToSquared(cameraPos) <= entry.cullDistSq;
  }
}

export interface ShadowDistanceNode {
  object: ThreeNS.Object3D;
  baseCastShadow: boolean;
}

/**
 * Zero-alloc per-mesh shadow distance toggle (`castShadow` only; leaves `visible` untouched).
 */
export function evaluateShadowDistancesInPlace(
  cameraPos: ThreeNS.Vector3,
  entries: ReadonlyArray<ShadowDistanceNode>,
  maxDistSq: number,
  scratchWorldPos: ThreeNS.Vector3,
): void {
  const safeMaxSq = Number.isFinite(maxDistSq) && maxDistSq > 0 ? maxDistSq : Infinity;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry.baseCastShadow) {
      entry.object.castShadow = false;
      continue;
    }
    entry.object.getWorldPosition(scratchWorldPos);
    entry.object.castShadow = scratchWorldPos.distanceToSquared(cameraPos) <= safeMaxSq;
  }
}

/**
 * Zero-alloc frustum visibility check with safe fallback:
 * returns `true` (visible) whenever `boundingSphere` is missing, non-finite, or throws.
 */
export function isObjectInFrustumSafe(
  object: ThreeNS.Object3D | null | undefined,
  frustum: ThreeNS.Frustum,
  scratchSphere: ThreeNS.Sphere,
): boolean {
  if (!object) return true;
  if (object.visible === false) return false;
  try {
    const geom = (object as ThreeNS.Mesh).geometry;
    if (!geom) return true;
    if (!geom.boundingSphere && typeof geom.computeBoundingSphere === 'function') {
      geom.computeBoundingSphere();
    }
    const bs = geom.boundingSphere;
    if (!bs || !Number.isFinite(bs.radius)) return true;
    scratchSphere.copy(bs);
    if (object.matrixWorld) {
      scratchSphere.applyMatrix4(object.matrixWorld);
    }
    if (
      !Number.isFinite(scratchSphere.radius) ||
      !Number.isFinite(scratchSphere.center.x) ||
      !Number.isFinite(scratchSphere.center.y) ||
      !Number.isFinite(scratchSphere.center.z)
    ) {
      return true;
    }
    return frustum.intersectsSphere(scratchSphere);
  } catch {
    return true;
  }
}

interface SharedWebgl3dState {
  THREE: typeof ThreeNS;
  renderer: ThreeNS.WebGLRenderer;
  canvas: HTMLCanvasElement;
  isSoftwareGl: boolean;
  supportsHalfFloatPostFx: boolean;
  contextLost: boolean;
  scene: ThreeNS.Scene | null;
  camera: ThreeNS.PerspectiveCamera | null;
  envTexture: ThreeNS.Texture | null;
  envRenderTarget: ThreeNS.WebGLRenderTarget | null;
  skyDomeMesh: ThreeNS.Mesh | null;
  skyDomeTimeUniform: { value: number } | null;
  reflectionTarget: ThreeNS.WebGLRenderTarget | null;
  reflectionCamera: ThreeNS.PerspectiveCamera | null;
  reflectionPlane: ThreeNS.Mesh | null;
  contactShadowMesh: ThreeNS.Mesh | null;
  contactShadowFollowGroup: ThreeNS.Object3D | null;
  contactShadowOffsetX: number;
  contactShadowOffsetZ: number;
  godRaysRig: GodRaysRigHandle | null;
  bloomComposer: SelectiveBloomComposerHandle | null;
  particleSystems: ParticleSystemHandle[];
  hasAnyTrailNode: boolean;
  hasAnyFootLockNode: boolean;
  cameraTargetGroup: ThreeNS.Object3D | null;
  meshIdToPivotGroup: Map<string, ThreeNS.Group>;
  baseMeshRecords: Map<string, BaseSceneMeshRecord>;
  activeCameraCurve: ThreeNS.CatmullRomCurve3 | null;
  activeLookAtCurve: ThreeNS.CatmullRomCurve3 | null;
  activeStaticCameraPos: [number, number, number] | null;
  activeStaticLookAtPoint: [number, number, number] | null;
  cameraPathScratch: Webgl3dCameraPathEvalOut;
  cameraPoseScratch: Webgl3dCameraPoseOut;
  cameraShakeScratch: Webgl3dCameraShakeOut;
  cameraImpulseScratch: Webgl3dCameraImpulseOut;
  cameraDriftScratch: Webgl3dCameraDriftOut;
  activeTerrain: MountedTerrainSampler | null;
  activeWorldBackgroundColor: string;
  activeSceneKey: string;
  activeWorldId: string;
  activeWorldKey: string;
  activeMountedShotId: string;
  activeMountedShotRef: unknown;
  activeShotOverlayKey: string;
  worldReuseCount: number;
  sceneRebuildCount: number;
  mergedBatchCount: number;
  activeDrawCallCount: number;
  mergeGeometriesOverride?: ((geometries: ThreeNS.BufferGeometry[], useGroups?: boolean) => ThreeNS.BufferGeometry | null) | null;
  postFxAddonsOverride?: PostFxAddonConstructors | null;
  animatedMeshes: AnimatedWebgl3dNode[];
  animatedInstancedMeshes: AnimatedInstancedMeshEntry[];
  instMotionScratch: InstanceMotionScratch;
  cullableNodes: CullableWebgl3dNode[];
  shotOverlayGroup: ThreeNS.Group | null;
  shotOverlayDisposables: Array<{ dispose: () => void }>;
  shotOverlayAnimatedMeshes: AnimatedWebgl3dNode[];
  shotOverlayCullableNodes: CullableWebgl3dNode[];
  shotOverlayRegisteredIds: string[];
  shotOverlayClipPlanes: Array<{
    spec: NormalizedWebgl3dClipPlane;
    plane: ThreeNS.Plane;
    helperMesh: ThreeNS.Mesh | null;
  }>;
  baseLights: BaseSceneLightEntry[];
  materialMap: Map<string, ThreeNS.Material>;
  materialSpecMap: Map<string, Webgl3dMaterialSpec>;
  allowShadowsThisScene: boolean;
  animatedLights: AnimatedWebgl3dLight[];
  hasAnyGazeNode: boolean;
  scratchVecA: ThreeNS.Vector3;
  scratchVecB: ThreeNS.Vector3;
  scratchVecC: ThreeNS.Vector3;
  scratchVecD: ThreeNS.Vector3;
  waterTimeUniforms: Array<{ value: number }>;
  clothTimeUniforms: Array<{ value: number }>;
  vfxTimeUniforms: Array<{ value: number }>;
  clothWaveEntries: Array<{ timeUniform: { value: number }; object: ThreeNS.Object3D }>;
  shotOverlayClothWaveEntries: Array<{ timeUniform: { value: number }; object: ThreeNS.Object3D }>;
  animatedCanvasMaps: AnimatedCanvasMapHandle[];
  shadowNodes: ShadowDistanceNode[];
  scratchFrustum: ThreeNS.Frustum;
  scratchProjScreenMat: ThreeNS.Matrix4;
  scratchSphere: ThreeNS.Sphere;
  baseBackgroundColor: string;
  baseBackgroundObj: ThreeNS.Color | ThreeNS.Texture | null;
  baseFogState: { enabled: boolean; colorHex: string; density: number } | null;
  baseSkyDomeVisible: boolean;
  activeSkyDomeVisible: boolean;
  baseSkyDomeUniforms: {
    topHex: string;
    horizonHex: string;
    bottomHex: string;
    sunDir: [number, number, number];
    sunSize: number;
    sunHalo: number;
    sunColorHex: string;
    starDensity: number;
    cloudsEnabled: number;
    cloudCoverage: number;
    cloudSpeed: number;
    cloudScale: number;
    cloudColorHex: string;
    cloudOpacity: number;
  } | null;
  envPostProcessDisabled: boolean;
  activeClipPlanes: Array<{
    spec: NormalizedWebgl3dClipPlane;
    plane: ThreeNS.Plane;
    helperMesh: ThreeNS.Mesh | null;
  }>;
  clipEvalScratch: Webgl3dClipPlaneEvalOut;
  glbVaultRigs: GlbRuntimeRigState[];
  disposedShotCount: number;
  disposables: Array<{ dispose: () => void }>;
  handleContextLost: (e: Event) => void;
  handleContextRestored: () => void;
}

let cachedThreeModule: typeof ThreeNS | null = null;
let cachedRoomEnvCtor: (new () => ThreeNS.Scene) | null = null;
let cachedPostFxAddons: PostFxAddonConstructors | null = null;
let cachedMergeGeometriesFn: ((geometries: ThreeNS.BufferGeometry[], useGroups?: boolean) => ThreeNS.BufferGeometry | null) | null = null;
let loadingThreePromise: Promise<typeof ThreeNS | null> | null = null;
let sharedState: SharedWebgl3dState | null = null;
let webglUnavailable = false;

function detectSoftwareWebgl(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Dynamically imports `three` (and optional `RoomEnvironment`) on demand (zero bundle cost on 2D blueprints).
 */
export async function preloadWebgl3dAddon(): Promise<boolean> {
  if (webglUnavailable || typeof document === 'undefined') return false;
  if (cachedThreeModule) return true;
  if (!loadingThreePromise) {
    loadingThreePromise = import('three')
      .then(async (mod) => {
        cachedThreeModule = mod;
        if (!cachedRoomEnvCtor) {
          try {
            const roomMod = await import('three/addons/environments/RoomEnvironment.js');
            cachedRoomEnvCtor = roomMod.RoomEnvironment as unknown as new () => ThreeNS.Scene;
          } catch {
            cachedRoomEnvCtor = null;
          }
        }
        if (!cachedPostFxAddons) {
          try {
            const [ecMod, rpMod, ubMod, spMod] = await Promise.all([
              import('three/addons/postprocessing/EffectComposer.js'),
              import('three/addons/postprocessing/RenderPass.js'),
              import('three/addons/postprocessing/UnrealBloomPass.js'),
              import('three/addons/postprocessing/ShaderPass.js').catch(() => null),
            ]);
            cachedPostFxAddons = {
              EffectComposer: ecMod.EffectComposer as unknown as PostFxAddonConstructors['EffectComposer'],
              RenderPass: rpMod.RenderPass as unknown as PostFxAddonConstructors['RenderPass'],
              UnrealBloomPass: ubMod.UnrealBloomPass as unknown as PostFxAddonConstructors['UnrealBloomPass'],
              ShaderPass: spMod?.ShaderPass
                ? (spMod.ShaderPass as unknown as PostFxAddonConstructors['ShaderPass'])
                : undefined,
            };
          } catch {
            cachedPostFxAddons = null;
          }
        }
        if (!cachedMergeGeometriesFn) {
          try {
            const bguMod = await import('three/addons/utils/BufferGeometryUtils.js');
            cachedMergeGeometriesFn =
              typeof bguMod.mergeGeometries === 'function' ? bguMod.mergeGeometries : null;
          } catch {
            cachedMergeGeometriesFn = null;
          }
        }
        return mod;
      })
      .catch((err) => {
        webglUnavailable = true;
        console.warn('[OmniFlow webgl_3d] Lazy Three.js load failed; falling back to 2D:', err);
        return null;
      })
      .finally(() => {
        loadingThreePromise = null;
      });
  }
  return Boolean(await loadingThreePromise);
}

/**
 * Convenience helper to await lazy Three.js loading only if any shot enables `engineLayer: "webgl_3d"`.
 * Returns immediately with `false` on pure 2D/2.5D projects.
 */
export async function ensureWebgl3dPreloadedForShots(shots: ReadonlyArray<unknown> | undefined): Promise<boolean> {
  if (!Array.isArray(shots) || !shots.some((s) => isWebgl3dShot(s))) {
    return false;
  }
  return preloadWebgl3dAddon();
}

/**
 * Resolves a dark fallback backdrop hex color for `engineLayer: "webgl_3d"` shots so lazy-load
 * or headless fallback frames never flash solid white `blank_canvas`.
 */
export function getWebgl3dFallbackBackgroundHex(shot: unknown): string {
  if (!isWebgl3dShot(shot)) return '#0B1120';
  const shotRec = shot as { webgl3d?: unknown; scene3d?: unknown };
  const rawCfg = shotRec.webgl3d ?? shotRec.scene3d;
  if (rawCfg && typeof rawCfg === 'object') {
    const bg = (rawCfg as { backgroundColor?: unknown }).backgroundColor;
    if (typeof bg === 'string' && HEX_6_RE.test(bg.trim())) {
      return bg.trim().toUpperCase();
    }
  }
  return '#0B1120';
}

function clearShotOverlayState(state: SharedWebgl3dState): void {
  for (let i = 0; i < state.shotOverlayRegisteredIds.length; i++) {
    state.meshIdToPivotGroup.delete(state.shotOverlayRegisteredIds[i]);
  }
  state.shotOverlayRegisteredIds = [];
  if (state.shotOverlayGroup) {
    state.shotOverlayGroup.clear();
  }
  for (let i = 0; i < state.shotOverlayDisposables.length; i++) {
    try {
      state.shotOverlayDisposables[i].dispose();
    } catch {
      // Ignore individual overlay disposal errors.
    }
  }
  state.shotOverlayDisposables = [];
  state.shotOverlayAnimatedMeshes = [];
  state.shotOverlayCullableNodes = [];
  state.shotOverlayClipPlanes = [];
  state.shotOverlayClothWaveEntries = [];
  if (state.renderer && 'clippingPlanes' in state.renderer) {
    state.renderer.clippingPlanes = [];
  }
}

function disposeActiveSceneGraph(state: SharedWebgl3dState): void {
  const hadMountedScene = state.scene !== null || state.disposables.length > 0 || state.shotOverlayDisposables.length > 0;
  clearShotOverlayState(state);
  if (state.shotOverlayGroup && state.scene) {
    state.scene.remove(state.shotOverlayGroup);
  }
  state.shotOverlayGroup = null;
  for (let i = 0; i < state.disposables.length; i++) {
    try {
      state.disposables[i].dispose();
    } catch {
      // Ignore individual disposal failures during cleanup.
    }
  }
  state.disposables = [];
  state.animatedMeshes = [];
  state.animatedInstancedMeshes = [];
  state.cullableNodes = [];
  state.baseLights = [];
  state.materialMap.clear();
  state.materialSpecMap.clear();
  state.animatedLights = [];
  state.waterTimeUniforms = [];
  state.clothTimeUniforms = [];
  state.vfxTimeUniforms = [];
  state.clothWaveEntries = [];
  state.shotOverlayClothWaveEntries = [];
  state.animatedCanvasMaps = [];
  state.shadowNodes = [];
  state.baseBackgroundColor = '';
  state.baseBackgroundObj = null;
  state.baseFogState = null;
  state.baseSkyDomeVisible = false;
  state.activeSkyDomeVisible = false;
  state.baseSkyDomeUniforms = null;
  state.envPostProcessDisabled = false;
  state.activeClipPlanes = [];
  state.skyDomeMesh = null;
  state.skyDomeTimeUniform = null;
  state.mergedBatchCount = 0;
  state.activeDrawCallCount = 0;
  state.reflectionPlane = null;
  state.contactShadowMesh = null;
  state.contactShadowFollowGroup = null;
  state.godRaysRig = null;
  state.particleSystems = [];
  state.hasAnyTrailNode = false;
  state.hasAnyFootLockNode = false;
  if (state.bloomComposer) {
    state.bloomComposer.dispose();
    state.bloomComposer = null;
  }
  state.cameraTargetGroup = null;
  state.glbVaultRigs = [];
  state.meshIdToPivotGroup.clear();
  state.baseMeshRecords.clear();
  state.activeCameraCurve = null;
  state.activeLookAtCurve = null;
  state.activeStaticCameraPos = null;
  state.activeStaticLookAtPoint = null;
  if (state.reflectionTarget) {
    state.reflectionTarget.dispose();
    state.reflectionTarget = null;
  }
  if (state.envRenderTarget) {
    state.envRenderTarget.dispose();
    state.envRenderTarget = null;
    state.envTexture = null;
  } else if (state.envTexture) {
    state.envTexture.dispose();
    state.envTexture = null;
  }
  if (state.scene) {
    state.scene.clear();
    state.scene = null;
  }
  state.activeSceneKey = '';
  state.activeWorldId = '';
  state.activeWorldKey = '';
  state.activeTerrain = null;
  state.activeWorldBackgroundColor = '';
  state.activeMountedShotId = '';
  state.activeMountedShotRef = null;
  state.activeShotOverlayKey = '';
  try {
    state.renderer.renderLists?.dispose?.();
  } catch {
    // Ignore on partial/mock renderers.
  }
  if (hadMountedScene) {
    state.disposedShotCount += 1;
  }
}

function ensureSharedRenderer(): SharedWebgl3dState | null {
  if (webglUnavailable || typeof document === 'undefined') return null;
  if (sharedState && !sharedState.contextLost) return sharedState;
  if (!cachedThreeModule) return null;

  const THREE = cachedThreeModule;
  const isSoftwareGl = detectSoftwareWebgl();
  const canvas = document.createElement('canvas');
  let renderer: ThreeNS.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isSoftwareGl,
      alpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    webglUnavailable = true;
    console.warn('[OmniFlow webgl_3d] WebGLRenderer init failed; falling back to 2D:', err);
    return null;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setPixelRatio(1);
  if ('transmissionResolutionScale' in renderer) {
    (renderer as ThreeNS.WebGLRenderer & { transmissionResolutionScale: number }).transmissionResolutionScale = 0.5;
  }
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  let supportsHalfFloatPostFx = false;
  if (!isSoftwareGl) {
    try {
      const gl = renderer.getContext();
      if (gl) {
        if (renderer.capabilities?.isWebGL2) {
          supportsHalfFloatPostFx = Boolean(
            gl.getExtension('EXT_color_buffer_float') ||
              gl.getExtension('EXT_color_buffer_half_float'),
          );
        } else {
          supportsHalfFloatPostFx = Boolean(
            gl.getExtension('OES_texture_half_float') &&
              gl.getExtension('EXT_color_buffer_half_float'),
          );
        }
      }
    } catch {
      supportsHalfFloatPostFx = false;
    }
  }

  const state: SharedWebgl3dState = {
    THREE,
    renderer,
    canvas,
    isSoftwareGl,
    supportsHalfFloatPostFx,
    contextLost: false,
    scene: null,
    camera: null,
    envTexture: null,
    envRenderTarget: null,
    skyDomeMesh: null,
    skyDomeTimeUniform: null,
    reflectionTarget: null,
    reflectionCamera: null,
    reflectionPlane: null,
    contactShadowMesh: null,
    contactShadowFollowGroup: null,
    contactShadowOffsetX: 0,
    contactShadowOffsetZ: 0,
    godRaysRig: null,
    bloomComposer: null,
    particleSystems: [],
    hasAnyTrailNode: false,
    hasAnyFootLockNode: false,
    cameraTargetGroup: null,
    meshIdToPivotGroup: new Map<string, ThreeNS.Group>(),
    baseMeshRecords: new Map<string, BaseSceneMeshRecord>(),
    activeCameraCurve: null,
    activeLookAtCurve: null,
    activeStaticCameraPos: null,
    activeStaticLookAtPoint: null,
    cameraPathScratch: {
      posX: 0,
      posY: 0,
      posZ: 0,
      targetX: 0,
      targetY: 0,
      targetZ: 0,
      rollDeg: 0,
      fov: 45,
      hasFov: false,
    },
    cameraPoseScratch: { posX: 0, posY: 0, posZ: 0, targetX: 0, targetY: 0, targetZ: 0, rollDeg: 0 },
    cameraShakeScratch: { posX: 0, posY: 0, posZ: 0, pitchDeg: 0, yawDeg: 0, rollDeg: 0 },
    cameraImpulseScratch: { posX: 0, posY: 0, posZ: 0, pitchDeg: 0, yawDeg: 0, rollDeg: 0 },
    cameraDriftScratch: { posX: 0, posY: 0, posZ: 0 },
    activeTerrain: null,
    activeWorldBackgroundColor: '',
    activeSceneKey: '',
    activeWorldId: '',
    activeWorldKey: '',
    activeMountedShotId: '',
    activeMountedShotRef: null,
    activeShotOverlayKey: '',
    worldReuseCount: 0,
    sceneRebuildCount: 0,
    mergedBatchCount: 0,
    activeDrawCallCount: 0,
    animatedMeshes: [],
    animatedInstancedMeshes: [],
    instMotionScratch: createInstanceMotionScratch(THREE),
    cullableNodes: [],
    shotOverlayGroup: null,
    shotOverlayDisposables: [],
    shotOverlayAnimatedMeshes: [],
    shotOverlayCullableNodes: [],
    shotOverlayRegisteredIds: [],
    shotOverlayClipPlanes: [],
    baseLights: [],
    materialMap: new Map<string, ThreeNS.Material>(),
    materialSpecMap: new Map<string, Webgl3dMaterialSpec>(),
    allowShadowsThisScene: false,
    animatedLights: [],
    hasAnyGazeNode: false,
    scratchVecA: new THREE.Vector3(),
    scratchVecB: new THREE.Vector3(),
    scratchVecC: new THREE.Vector3(),
    scratchVecD: new THREE.Vector3(),
    waterTimeUniforms: [],
    clothTimeUniforms: [],
    vfxTimeUniforms: [],
    clothWaveEntries: [],
    shotOverlayClothWaveEntries: [],
    animatedCanvasMaps: [],
    shadowNodes: [],
    scratchFrustum: new THREE.Frustum(),
    scratchProjScreenMat: new THREE.Matrix4(),
    scratchSphere: new THREE.Sphere(),
    baseBackgroundColor: '',
    baseBackgroundObj: null,
    baseFogState: null,
    baseSkyDomeVisible: false,
    activeSkyDomeVisible: false,
    baseSkyDomeUniforms: null,
    envPostProcessDisabled: false,
    activeClipPlanes: [],
    clipEvalScratch: { nx: 0, ny: 1, nz: 0, constant: 0 },
    glbVaultRigs: [],
    disposedShotCount: 0,
    disposables: [],
    handleContextLost: (e: Event) => {
      e.preventDefault();
      state.contextLost = true;
      recordWebgl3dRuntimeError({
        scope: 'context',
        error: 'WebGL context lost; gracefully falling back to 2D.',
      });
      console.warn('[OmniFlow webgl_3d] WebGL context lost; gracefully falling back to 2D.');
    },
    handleContextRestored: () => {
      state.contextLost = false;
      state.activeSceneKey = '';
      state.activeWorldId = '';
      state.activeWorldKey = '';
      state.activeShotOverlayKey = '';
    },
  };
  canvas.addEventListener('webglcontextlost', state.handleContextLost, false);
  canvas.addEventListener('webglcontextrestored', state.handleContextRestored, false);
  sharedState = state;
  return state;
}

function buildProceduralDisplacementTexture(
  THREE: typeof ThreeNS,
  seed: number,
  frequency: number,
): ThreeNS.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const cvs = document.createElement('canvas');
  cvs.width = size;
  cvs.height = size;
  const cctx = cvs.getContext('2d');
  if (!cctx) return null;
  const img = cctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * frequency * Math.PI * 2;
      const ny = (y / size) * frequency * Math.PI * 2;
      const h =
        0.5 +
        0.28 * Math.sin(nx + seed) * Math.cos(ny + seed * 0.7) +
        0.22 * Math.sin(nx * 2.1 - ny * 1.7 + seed * 1.3);
      const val = clamp(Math.round(h * 255), 0, 255);
      const idx = (y * size + x) * 4;
      img.data[idx] = val;
      img.data[idx + 1] = val;
      img.data[idx + 2] = val;
      img.data[idx + 3] = 255;
    }
  }
  cctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cvs);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function buildProceduralSkyTexture(
  THREE: typeof ThreeNS,
  topColor: string,
  horizonColor: string,
  bottomColor: string,
): ThreeNS.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cvs = document.createElement('canvas');
  cvs.width = 64;
  cvs.height = 128;
  const cctx = cvs.getContext('2d');
  if (!cctx) return null;
  const grad = cctx.createLinearGradient(0, 0, 0, cvs.height);
  grad.addColorStop(0, topColor);
  grad.addColorStop(0.5, horizonColor);
  grad.addColorStop(1, bottomColor);
  cctx.fillStyle = grad;
  cctx.fillRect(0, 0, cvs.width, cvs.height);
  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

function buildSkyDomeMesh(
  THREE: typeof ThreeNS,
  config: NormalizedWebgl3dConfig,
  disposables: Array<{ dispose: () => void }>,
): { mesh: ThreeNS.Mesh; timeUniform: { value: number } } {
  const sky = config.skyDome;
  const radius = Math.max(10, Math.min(40, config.cameraFar * 0.35));
  const geom = new THREE.SphereGeometry(radius, 32, 20);
  const timeUniform = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      uTime: timeUniform,
      uTopColor: { value: new THREE.Color(config.skyTopColor) },
      uHorizonColor: { value: new THREE.Color(config.skyHorizonColor) },
      uBottomColor: { value: new THREE.Color(config.skyBottomColor) },
      uSunDir: { value: new THREE.Vector3(sky.sunDir[0], sky.sunDir[1], sky.sunDir[2]).normalize() },
      uSunSize: { value: sky.sunSize },
      uSunHalo: { value: sky.sunHalo },
      uSunColor: { value: new THREE.Color(sky.sunColor) },
      uStarDensity: { value: sky.starDensity },
      uCloudsEnabled: { value: sky.cloudsEnabled ? 1.0 : 0.0 },
      uCloudCoverage: { value: sky.cloudCoverage },
      uCloudSpeed: { value: sky.cloudSpeed },
      uCloudScale: { value: sky.cloudScale },
      uCloudColor: { value: new THREE.Color(sky.cloudColor) },
      uCloudOpacity: { value: sky.cloudOpacity },
    },
    vertexShader: `
      varying vec3 vSkyDir;
      void main() {
        vSkyDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uBottomColor;
      uniform vec3 uSunDir;
      uniform float uSunSize;
      uniform float uSunHalo;
      uniform vec3 uSunColor;
      uniform float uStarDensity;
      uniform float uCloudsEnabled;
      uniform float uCloudCoverage;
      uniform float uCloudSpeed;
      uniform float uCloudScale;
      uniform vec3 uCloudColor;
      uniform float uCloudOpacity;
      varying vec3 vSkyDir;

      ${WEBGL3D_SHARED_MOD289_NOISE_GLSL}

      void main() {
        vec3 dir = normalize(vSkyDir);
        float elev = clamp(dir.y, -1.0, 1.0);
        vec3 col = elev >= 0.0
          ? mix(uHorizonColor, uTopColor, pow(elev, 0.65))
          : mix(uHorizonColor, uBottomColor, pow(-elev, 0.55));

        if (uSunSize > 0.0005 || uSunHalo > 0.0005) {
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          if (uSunHalo > 0.0005) {
            float halo = pow(sunDot, 12.0) * 0.45 + pow(sunDot, 96.0) * 0.75;
            col += uSunColor * halo * uSunHalo;
          }
          if (uSunSize > 0.0005) {
            float cosOuter = cos(uSunSize);
            float cosInner = cos(uSunSize * 0.72);
            float disc = smoothstep(cosOuter, cosInner, sunDot);
            col = mix(col, uSunColor * 1.45, disc);
          }
        }

        if (uStarDensity > 0.001 && elev > -0.02) {
          vec3 starCell = floor(dir * 120.0);
          vec3 starLocal = fract(dir * 120.0) - 0.5;
          float rnd = _ofHash3(starCell);
          float thresh = mix(0.996, 0.945, uStarDensity);
          if (rnd > thresh) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.2 + rnd * 91.7);
            float spot = smoothstep(0.38, 0.04, length(starLocal));
            float horizonFade = smoothstep(-0.02, 0.22, elev);
            col += vec3(0.95, 0.97, 1.0) * spot * twinkle * horizonFade * 1.15;
          }
        }

        if (uCloudsEnabled > 0.5 && elev > 0.01) {
          vec2 uv = dir.xz / (elev + 0.24);
          vec3 cloudCoord = vec3(
            uv.x * uCloudScale + uTime * uCloudSpeed,
            0.35,
            uv.y * uCloudScale + uTime * uCloudSpeed * 0.35
          );
          float n = _ofFbm289(cloudCoord);
          float lowEdge = mix(0.86, 0.22, uCloudCoverage);
          float alpha = smoothstep(lowEdge, min(1.0, lowEdge + 0.28), n);
          float horizonFade = smoothstep(0.01, 0.20, elev);
          float sunLit = 0.85 + 0.30 * max(dot(dir, normalize(uSunDir)), 0.0);
          col = mix(col, uCloudColor * sunLit, clamp(alpha * horizonFade * uCloudOpacity, 0.0, 1.0));
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  disposables.push(geom, mat);
  return { mesh, timeUniform };
}

function parseHexRgb(hex: string): [number, number, number] {
  const c = sanitizeHex(hex, '#CBD5E1').slice(1);
  return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)];
}

function buildProceduralNoiseTextures(
  THREE: typeof ThreeNS,
  noiseSpec: NormalizedWebgl3dProceduralNoise,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>,
): {
  albedoTex?: ThreeNS.CanvasTexture;
  bumpTex?: ThreeNS.CanvasTexture;
  roughnessTex?: ThreeNS.CanvasTexture;
} {
  if (!noiseSpec.enabled || typeof document === 'undefined') return {};
  const size = noiseSpec.size;
  const needAlbedo = noiseSpec.albedoMap;
  const needBump = noiseSpec.bumpMap;
  const needRough = noiseSpec.roughnessMap;
  if (!needAlbedo && !needBump && !needRough) return {};

  const aCvs = needAlbedo ? document.createElement('canvas') : null;
  const bCvs = needBump ? document.createElement('canvas') : null;
  const rCvs = needRough ? document.createElement('canvas') : null;
  const aCtx = aCvs ? ((aCvs.width = size), (aCvs.height = size), aCvs.getContext('2d')) : null;
  const bCtx = bCvs ? ((bCvs.width = size), (bCvs.height = size), bCvs.getContext('2d')) : null;
  const rCtx = rCvs ? ((rCvs.width = size), (rCvs.height = size), rCvs.getContext('2d')) : null;

  const aImg = aCtx ? aCtx.createImageData(size, size) : null;
  const bImg = bCtx ? bCtx.createImageData(size, size) : null;
  const rImg = rCtx ? rCtx.createImageData(size, size) : null;

  const [rA, gA, bA] = parseHexRgb(noiseSpec.color);
  const [rB, gB, bB] = parseHexRgb(noiseSpec.secondaryColor);
  const rMin = noiseSpec.roughnessRange[0];
  const rMax = noiseSpec.roughnessRange[1];

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = sampleProceduralPatternValue(noiseSpec.type, u, v, noiseSpec.freq, noiseSpec.seed, noiseSpec.octaves);
      const t = clamp(0.5 + (n - 0.5) * (0.35 + noiseSpec.contrast * 1.4), 0, 1);
      const idx = (y * size + x) * 4;
      if (aImg) {
        aImg.data[idx] = Math.round(rB + (rA - rB) * t);
        aImg.data[idx + 1] = Math.round(gB + (gA - gB) * t);
        aImg.data[idx + 2] = Math.round(bB + (bA - bB) * t);
        aImg.data[idx + 3] = 255;
      }
      if (bImg) {
        const bv = Math.round(n * 255);
        bImg.data[idx] = bv;
        bImg.data[idx + 1] = bv;
        bImg.data[idx + 2] = bv;
        bImg.data[idx + 3] = 255;
      }
      if (rImg) {
        const rv = Math.round(clamp(rMin + (1 - n) * (rMax - rMin), 0, 1) * 255);
        rImg.data[idx] = rv;
        rImg.data[idx + 1] = rv;
        rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
  }

  const cfgTex = (cvs: HTMLCanvasElement, isSrgb: boolean): ThreeNS.CanvasTexture => {
    const tex = new THREE.CanvasTexture(cvs);
    tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(noiseSpec.repeat[0], noiseSpec.repeat[1]);
    tex.anisotropy = Math.max(1, Math.min(4, maxAnisotropy));
    tex.needsUpdate = true;
    disposables.push(tex);
    return tex;
  };

  let albedoTex: ThreeNS.CanvasTexture | undefined;
  let bumpTex: ThreeNS.CanvasTexture | undefined;
  let roughnessTex: ThreeNS.CanvasTexture | undefined;
  if (aCtx && aCvs && aImg) {
    aCtx.putImageData(aImg, 0, 0);
    albedoTex = cfgTex(aCvs, true);
  }
  if (bCtx && bCvs && bImg) {
    bCtx.putImageData(bImg, 0, 0);
    bumpTex = cfgTex(bCvs, false);
  }
  if (rCtx && rCvs && rImg) {
    rCtx.putImageData(rImg, 0, 0);
    roughnessTex = cfgTex(rCvs, false);
  }
  return { albedoTex, bumpTex, roughnessTex };
}

function buildWaterShaderMaterial(
  THREE: typeof ThreeNS,
  water: NormalizedWebgl3dWaterShader,
  fogEnabled: boolean,
  fogColor: string,
  fogDensity: number,
  fogNear: number,
  fogMax: number,
  sunDir: [number, number, number],
  waterTimeUniforms: Array<{ value: number }>,
  disposables: Array<{ dispose: () => void }>,
  ribbonFlow = false,
): ThreeNS.ShaderMaterial {
  const timeUniform = { value: 0 };
  waterTimeUniforms.push(timeUniform);
  if (ribbonFlow) {
    const mat = new THREE.ShaderMaterial({
      transparent: water.opacity < 0.999,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: timeUniform,
        uWaveFreq: { value: water.waveFreq },
        uWaveAmp: { value: water.waveAmp },
        uSpeed: { value: water.speed },
        uBaseColor: { value: new THREE.Color(water.baseColor) },
        uDeepColor: { value: new THREE.Color(water.deepColor) },
        uHighlightColor: { value: new THREE.Color(water.highlightColor) },
        uReflectivity: { value: water.reflectivity },
        uFresnelPower: { value: water.fresnelPower !== null ? water.fresnelPower : 3.0 },
        uFoamWidth: { value: water.foamWidth },
        uFoamColor: { value: new THREE.Color(water.foamColor) },
        uFlowSpeed: { value: water.flowSpeed },
        uFlowDir: { value: new THREE.Vector2(water.flowDir[0], water.flowDir[1]) },
        uWaveHeight: { value: water.waveHeight !== null ? water.waveHeight : water.waveAmp },
        uOpacity: { value: water.opacity },
        uSunDir: { value: new THREE.Vector3(sunDir[0], sunDir[1], sunDir[2]).normalize() },
        uFogEnabled: { value: fogEnabled ? 1.0 : 0.0 },
        uFogColor: { value: new THREE.Color(fogColor) },
        uFogDensity: { value: fogDensity },
        uFogNearOffset: { value: fogNear },
        uFogMaxFactor: { value: fogMax },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vViewDist;
        void main() {
          vUv = uv;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPosition.xyz;
          vec4 mvPos = viewMatrix * worldPosition;
          vViewDist = length(mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uWaveFreq;
        uniform float uWaveAmp;
        uniform float uSpeed;
        uniform vec3 uBaseColor;
        uniform vec3 uDeepColor;
        uniform vec3 uHighlightColor;
        uniform float uReflectivity;
        uniform float uFresnelPower;
        uniform float uFoamWidth;
        uniform vec3 uFoamColor;
        uniform float uFlowSpeed;
        uniform vec2 uFlowDir;
        uniform float uWaveHeight;
        uniform float uOpacity;
        uniform vec3 uSunDir;
        uniform float uFogEnabled;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uFogNearOffset;
        uniform float uFogMaxFactor;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vViewDist;
        void main() {
          float flowT = uTime * uSpeed;
          vec2 flowShift = abs(uFlowSpeed) > 0.0001
            ? uFlowDir * (uTime * uFlowSpeed * 0.45)
            : vec2(flowT * 0.45, 0.0);
          vec2 flowUv = vUv - flowShift;
          float effAmp = uWaveHeight;
          float s1 = sin(flowUv.x * uWaveFreq * 3.1 + sin(flowUv.y * 6.28318) * 1.1);
          float s2 = sin(flowUv.x * uWaveFreq * 5.7 - flowUv.y * 9.4 + flowT * 0.8);
          float wave = (s1 * 0.62 + s2 * 0.38);
          float bankEdge = 1.0 - smoothstep(0.0, 0.22, min(vUv.y, 1.0 - vUv.y));
          float crest = smoothstep(-0.2, 0.9, wave);
          vec3 N = normalize(vWorldNormal + vec3(s2 * effAmp * 0.8, 0.0, s1 * effAmp * 0.8));
          vec3 V = normalize(cameraPosition - vWorldPos);
          if (dot(N, V) < 0.0) N = -N;
          float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), uFresnelPower) * uReflectivity;
          vec3 col = mix(uDeepColor, uBaseColor, 0.35 + crest * 0.65);
          col = mix(col, uHighlightColor, clamp(fresnel + bankEdge * 0.35 + smoothstep(0.68, 0.98, wave) * 0.32, 0.0, 0.92));
          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(N, H), 0.0), 48.0) * (0.35 + 0.75 * uReflectivity);
          col += uHighlightColor * spec;
          if (uFoamWidth > 0.001) {
            float foamEdge = 1.0 - smoothstep(0.0, mix(0.04, 0.42, uFoamWidth), min(vUv.y, 1.0 - vUv.y));
            float foamCrest = smoothstep(mix(0.86, 0.34, uFoamWidth), 0.98, wave);
            float foamBreak = 0.55 + 0.45 * sin(flowUv.x * uWaveFreq * 9.5 + flowUv.y * 17.0);
            float foamMask = clamp((foamEdge * 0.9 + foamCrest * 0.7) * foamBreak, 0.0, 0.92);
            col = mix(col, uFoamColor, foamMask);
          }
          if (uFogEnabled > 0.5) {
            float fDist = max(0.0, vViewDist - uFogNearOffset);
            float fFactor = min(1.0 - exp(-uFogDensity * uFogDensity * fDist * fDist), uFogMaxFactor);
            col = mix(col, uFogColor, clamp(fFactor, 0.0, 1.0));
          }
          gl_FragColor = vec4(col, uOpacity);
        }
      `,
    });
    disposables.push(mat);
    return mat;
  }
  const mat = new THREE.ShaderMaterial({
    transparent: water.opacity < 0.999,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: timeUniform,
      uWaveFreq: { value: water.waveFreq },
      uWaveAmp: { value: water.waveAmp },
      uSpeed: { value: water.speed },
      uBaseColor: { value: new THREE.Color(water.baseColor) },
      uDeepColor: { value: new THREE.Color(water.deepColor) },
      uHighlightColor: { value: new THREE.Color(water.highlightColor) },
      uReflectivity: { value: water.reflectivity },
      uFresnelPower: { value: water.fresnelPower !== null ? water.fresnelPower : 3.4 },
      uFoamWidth: { value: water.foamWidth },
      uFoamColor: { value: new THREE.Color(water.foamColor) },
      uFlowSpeed: { value: water.flowSpeed },
      uFlowDir: { value: new THREE.Vector2(water.flowDir[0], water.flowDir[1]) },
      uWaveHeight: { value: water.waveHeight !== null ? water.waveHeight : water.waveAmp },
      uOpacity: { value: water.opacity },
      uSunDir: { value: new THREE.Vector3(sunDir[0], sunDir[1], sunDir[2]).normalize() },
      uFogEnabled: { value: fogEnabled ? 1.0 : 0.0 },
      uFogColor: { value: new THREE.Color(fogColor) },
      uFogDensity: { value: fogDensity },
      uFogNearOffset: { value: fogNear },
      uFogMaxFactor: { value: fogMax },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uWaveFreq;
      uniform float uWaveAmp;
      uniform float uSpeed;
      uniform float uFlowSpeed;
      uniform vec2 uFlowDir;
      uniform float uWaveHeight;
      varying vec2 vWaterUv;
      varying vec3 vWorldPos;
      varying vec2 vLocalPlanar;
      varying vec3 vPlaneTangentX;
      varying vec3 vPlaneTangentY;
      varying vec3 vPlaneNormal;
      varying float vViewDist;

      float evalSwell(vec2 wp, float t, float freq, float amp) {
        float p1 = dot(wp, vec2(0.9239, 0.3827)) * freq + t * 1.15;
        float p2 = dot(wp, vec2(-0.5253, 0.8509)) * (freq * 1.31) - t * 0.95;
        float p3 = dot(wp, vec2(0.3272, -0.9450)) * (freq * 1.79) + t * 1.42;
        float p4 = dot(wp, vec2(-0.8716, -0.4903)) * (freq * 2.23) - t * 1.68;
        return (sin(p1) * 0.42 + sin(p2) * 0.28 + sin(p3) * 0.18 + sin(p4) * 0.12) * amp;
      }

      void main() {
        vWaterUv = uv;
        vec2 basisScale = vec2(
          max(0.001, length(modelMatrix[0].xyz)),
          max(0.001, length(modelMatrix[1].xyz))
        );
        vec2 wp = position.xy * basisScale;
        vec2 flowWp = wp - uFlowDir * (uTime * uFlowSpeed);
        float t = uTime * uSpeed;
        float h = evalSwell(flowWp, t, uWaveFreq, uWaveHeight);

        vec3 p = position;
        p.z += h / max(0.001, length(modelMatrix[2].xyz));

        vec3 tx = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
        vec3 ty = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
        vPlaneTangentX = tx;
        vPlaneTangentY = ty;
        vPlaneNormal = normalize(cross(tx, ty));
        vLocalPlanar = flowWp;

        vec4 worldPosition = modelMatrix * vec4(p, 1.0);
        vWorldPos = worldPosition.xyz;
        vec4 mvPos = viewMatrix * worldPosition;
        vViewDist = length(mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uWaveFreq;
      uniform float uWaveAmp;
      uniform float uSpeed;
      uniform vec3 uBaseColor;
      uniform vec3 uDeepColor;
      uniform vec3 uHighlightColor;
      uniform float uReflectivity;
      uniform float uFresnelPower;
      uniform float uFoamWidth;
      uniform vec3 uFoamColor;
      uniform float uFlowSpeed;
      uniform vec2 uFlowDir;
      uniform float uWaveHeight;
      uniform float uOpacity;
      uniform vec3 uSunDir;
      uniform float uFogEnabled;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uFogNearOffset;
      uniform float uFogMaxFactor;
      varying vec2 vWaterUv;
      varying vec3 vWorldPos;
      varying vec2 vLocalPlanar;
      varying vec3 vPlaneTangentX;
      varying vec3 vPlaneTangentY;
      varying vec3 vPlaneNormal;
      varying float vViewDist;

      vec3 evalWaveField(vec2 wp, float t, float freq, float amp) {
        vec2 d1 = vec2(0.9239, 0.3827);
        vec2 d2 = vec2(-0.5253, 0.8509);
        vec2 d3 = vec2(0.3272, -0.9450);
        vec2 d4 = vec2(-0.8716, -0.4903);
        vec2 d5 = vec2(0.7547, 0.6561);
        vec2 d6 = vec2(-0.6428, 0.7660);

        float f1 = freq;
        float f2 = freq * 1.31;
        float f3 = freq * 1.79;
        float f4 = freq * 2.23;
        float f5 = freq * 3.47;
        float f6 = freq * 4.89;

        float p1 = dot(wp, d1) * f1 + t * 1.15;
        float p2 = dot(wp, d2) * f2 - t * 0.95;
        float p3 = dot(wp, d3) * f3 + t * 1.42;
        float p4 = dot(wp, d4) * f4 - t * 1.68;
        float p5 = dot(wp, d5) * f5 + t * 2.15;
        float p6 = dot(wp, d6) * f6 - t * 2.45;

        float h = (
          sin(p1) * 0.40 +
          sin(p2) * 0.26 +
          sin(p3) * 0.17 +
          sin(p4) * 0.11 +
          sin(p5) * 0.04 +
          sin(p6) * 0.02
        ) * amp;

        vec2 grad = (
          d1 * (cos(p1) * 0.40 * f1) +
          d2 * (cos(p2) * 0.26 * f2) +
          d3 * (cos(p3) * 0.17 * f3) +
          d4 * (cos(p4) * 0.11 * f4) +
          d5 * (cos(p5) * 0.04 * f5) +
          d6 * (cos(p6) * 0.02 * f6)
        ) * amp;

        return vec3(h, grad);
      }

      void main() {
        float t = uTime * uSpeed;
        vec3 wf = evalWaveField(vLocalPlanar, t, uWaveFreq, uWaveHeight);
        float waveH = wf.x;
        vec2 rawGrad = wf.yz;
        // Soft-clamp steep gradients so ripples stay silky liquid curves without faceted ridges
        vec2 grad = rawGrad / sqrt(1.0 + dot(rawGrad, rawGrad) * 1.8);

        vec3 N = normalize(vPlaneNormal - vPlaneTangentX * grad.x - vPlaneTangentY * grad.y);
        vec3 V = normalize(cameraPosition - vWorldPos);
        if (dot(N, V) < 0.0) {
          N = -N;
        }
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, uFresnelPower) * uReflectivity;
        float crest = smoothstep(-max(0.001, uWaveHeight), max(0.001, uWaveHeight), waveH);
        vec3 col = mix(uDeepColor, uBaseColor, 0.35 + crest * 0.65);
        col = mix(col, uHighlightColor, clamp(fresnel, 0.0, 0.90));

        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 64.0) * (0.40 + 0.85 * uReflectivity);
        col += uHighlightColor * spec;

        if (uFoamWidth > 0.001) {
          float edgeDist = min(min(vWaterUv.x, 1.0 - vWaterUv.x), min(vWaterUv.y, 1.0 - vWaterUv.y));
          float shoreBand = 1.0 - smoothstep(0.0, mix(0.03, 0.28, uFoamWidth), edgeDist);
          float crestFoam = smoothstep(mix(0.88, 0.45, uFoamWidth), 0.98, crest);
          float lace = 0.52 + 0.48 * sin(vLocalPlanar.x * uWaveFreq * 3.7 + sin(vLocalPlanar.y * uWaveFreq * 2.9 - t * 0.9));
          float foamMask = clamp((shoreBand * 0.88 + crestFoam * 0.68) * lace, 0.0, 0.90);
          col = mix(col, uFoamColor, foamMask);
        }

        if (uFogEnabled > 0.5) {
          float fDist = max(0.0, vViewDist - uFogNearOffset);
          float fFactor = min(1.0 - exp(-uFogDensity * uFogDensity * fDist * fDist), uFogMaxFactor);
          col = mix(col, uFogColor, clamp(fFactor, 0.0, 1.0));
        }
        gl_FragColor = vec4(col, uOpacity);
      }
    `,
  });
  disposables.push(mat);
  return mat;
}

export function attachClothWaveToMaterial(
  THREE: typeof ThreeNS,
  mat: ThreeNS.MeshStandardMaterial | ThreeNS.MeshPhysicalMaterial | ThreeNS.MeshToonMaterial,
  cloth: NormalizedWebgl3dClothWave,
  clothTimeUniforms: Array<{ value: number }>,
): { value: number } {
  const timeUniform = { value: 0 };
  clothTimeUniforms.push(timeUniform);
  const pinMode =
    cloth.pinEdge === 'bottom'
      ? 1
      : cloth.pinEdge === 'left'
        ? 2
        : cloth.pinEdge === 'right'
          ? 3
          : cloth.pinEdge === 'center'
            ? 4
            : cloth.pinEdge === 'none'
              ? 5
              : 0;
  const axisMode = cloth.axis === 'x' ? 0 : cloth.axis === 'y' ? 1 : 2;
  mat.side = THREE.DoubleSide;
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => {
    const base = typeof prevKey === 'function' ? prevKey.call(mat) : 'std';
    return `${base}_cloth_${pinMode}_${axisMode}`;
  };
  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(mat, shader, renderer);
    shader.uniforms.uClothTime = timeUniform;
    shader.uniforms.uClothAmp = { value: cloth.amp };
    shader.uniforms.uClothFreq = { value: cloth.freq };
    shader.uniforms.uClothSpeed = { value: cloth.speed };
    shader.uniforms.uClothPinMode = { value: pinMode };
    shader.uniforms.uClothAxis = { value: axisMode };
    shader.vertexShader =
      `uniform float uClothTime;\nuniform float uClothAmp;\nuniform float uClothFreq;\nuniform float uClothSpeed;\nuniform float uClothPinMode;\nuniform float uClothAxis;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float _pinW = 1.0;
        if (uClothPinMode < 0.5) {
          _pinW = pow(clamp(1.0 - uv.y, 0.0, 1.0), 1.35);
        } else if (uClothPinMode < 1.5) {
          _pinW = pow(clamp(uv.y, 0.0, 1.0), 1.35);
        } else if (uClothPinMode < 2.5) {
          _pinW = pow(clamp(uv.x, 0.0, 1.0), 1.35);
        } else if (uClothPinMode < 3.5) {
          _pinW = pow(clamp(1.0 - uv.x, 0.0, 1.0), 1.35);
        } else if (uClothPinMode < 4.5) {
          _pinW = smoothstep(0.0, 0.5, length(uv - vec2(0.5)));
        }
        float _ct = uClothTime * uClothSpeed;
        float _w = (sin(position.x * uClothFreq + position.y * uClothFreq * 0.72 - _ct)
          + 0.45 * cos(position.y * uClothFreq * 1.38 - position.x * uClothFreq * 0.45 + _ct * 1.28))
          * uClothAmp * _pinW;
        if (uClothAxis < 0.5) {
          transformed.x += _w;
        } else if (uClothAxis < 1.5) {
          transformed.y += _w;
        } else {
          transformed.z += _w;
        }`,
      );
  };
  mat.needsUpdate = true;
  return timeUniform;
}

function buildGeometry(
  THREE: typeof ThreeNS,
  spec: Webgl3dMeshSpec,
  waterSegmentsOverride?: number,
  clothSegmentsOverride?: number,
  quality?: NormalizedWebgl3dQualityProfile,
): ThreeNS.BufferGeometry {
  const lod = (base: number, min = 4) => (quality ? applyWebgl3dLodSegmentScale(base, quality, min) : base);
  const arr = Array.isArray(spec.size) ? spec.size : null;
  const s = isFiniteNum(spec.size) ? spec.size : 1;
  switch (spec.geometry) {
    case 'sphere':
      return new THREE.SphereGeometry(
        isFiniteNum(spec.radius) ? Math.max(0.01, spec.radius) : s,
        lod(24, 8),
        lod(18, 6),
      );
    case 'plane': {
      const rawSegs =
        waterSegmentsOverride ??
        clothSegmentsOverride ??
        (isFiniteNum(spec.segments) ? clamp(Math.round(spec.segments), 2, WEBGL3D_MAX_WATER_SEGMENTS) : 16);
      const segs = lod(rawSegs, 2);
      return new THREE.PlaneGeometry(
        isFiniteNum(spec.width) ? Math.max(0.01, spec.width) : arr ? arr[0] : s * 4,
        isFiniteNum(spec.height) ? Math.max(0.01, spec.height) : isFiniteNum(spec.depth) ? Math.max(0.01, spec.depth) : arr ? arr[1] : s * 4,
        segs,
        segs,
      );
    }
    case 'cylinder':
      return new THREE.CylinderGeometry(
        isFiniteNum(spec.radiusTop) ? Math.max(0, spec.radiusTop) : isFiniteNum(spec.radius) ? Math.max(0, spec.radius) : arr ? arr[0] : s * 0.5,
        isFiniteNum(spec.radiusBottom) ? Math.max(0, spec.radiusBottom) : isFiniteNum(spec.radius) ? Math.max(0, spec.radius) : arr ? arr[1] : s * 0.5,
        isFiniteNum(spec.height) ? Math.max(0.01, spec.height) : isFiniteNum(spec.length) ? Math.max(0.01, spec.length) : arr ? arr[2] : s * 1.5,
        lod(24, 8),
      );
    case 'cone':
      return new THREE.ConeGeometry(
        isFiniteNum(spec.radius) ? Math.max(0.01, spec.radius) : isFiniteNum(spec.radiusBottom) ? Math.max(0.01, spec.radiusBottom) : arr ? arr[0] : s * 0.6,
        isFiniteNum(spec.height) ? Math.max(0.01, spec.height) : isFiniteNum(spec.length) ? Math.max(0.01, spec.length) : arr ? arr[1] : s * 1.5,
        lod(24, 8),
      );
    case 'torus':
      return new THREE.TorusGeometry(
        isFiniteNum(spec.radius) ? Math.max(0.01, spec.radius) : arr ? arr[0] : s * 0.7,
        isFiniteNum(spec.tube) ? Math.max(0.005, spec.tube) : arr ? arr[1] : s * 0.22,
        lod(16, 6),
        lod(36, 12),
      );
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(
        isFiniteNum(spec.radius) ? Math.max(0.01, spec.radius) : s,
        quality?.enabled && quality.mode === 'draft' ? 0 : 1,
      );
    case 'capsule':
      return new THREE.CapsuleGeometry(
        isFiniteNum(spec.radius) ? Math.max(0.01, spec.radius) : arr ? arr[0] : s * 0.35,
        isFiniteNum(spec.length) ? Math.max(0.01, spec.length) : isFiniteNum(spec.height) ? Math.max(0.01, spec.height) : arr ? arr[1] : s,
        lod(6, 3),
        lod(12, 6),
      );
    case 'lathe': {
      const rawPts = normalizeWebgl3dLathePoints(spec.points);
      const profilePts =
        spec.smooth === true
          ? resampleLathePointsCatmullRom(
              rawPts,
              Math.min(WEBGL3D_MAX_LATHE_POINTS, Math.max(rawPts.length * 3, 20)),
              WEBGL3D_MAX_LATHE_POINTS,
            )
          : rawPts;
      const pts = profilePts.map(([r, y]) => new THREE.Vector2(r * s, y * s));
      const rawLatheSegs = isFiniteNum(spec.segments)
        ? clamp(Math.round(spec.segments), 6, WEBGL3D_MAX_LATHE_SEGMENTS)
        : 20;
      const latheSegs = lod(rawLatheSegs, 6);
      const phiStart = ((isFiniteNum(spec.phiStartDeg) ? spec.phiStartDeg : 0) * Math.PI) / 180;
      const phiLenDeg = clamp(isFiniteNum(spec.phiLengthDeg) ? spec.phiLengthDeg : 360, 10, 360);
      const phiLen = (phiLenDeg * Math.PI) / 180;
      const latheGeom = new THREE.LatheGeometry(pts, latheSegs, phiStart, phiLen);
      if (spec.weldNormals === true && phiLenDeg >= 359.5) {
        weldLatheSeamNormals(latheGeom, pts.length, latheSegs);
      }
      return latheGeom;
    }
    case 'extrude':
      return buildExtrudeGeometry(THREE, {
        ...spec,
        outline: Array.isArray(spec.outlinePoints)
          ? spec.outlinePoints
          : Array.isArray(spec.outline)
            ? spec.outline
            : undefined,
        path2d: spec.path2d,
        holes: spec.holes,
      });
    case 'tube':
      return buildTubeGeometry(THREE, {
        ...spec,
        outline: undefined,
        radiusStart: spec.radiusStart,
        radiusEnd: spec.radiusEnd,
        radiusProfile: spec.radiusProfile,
      });
    case 'terrain': {
      const mergedTerrain: Webgl3dTerrainSpec = {
        width: spec.width,
        depth: spec.depth,
        height: spec.height,
        size: spec.size,
        segments: spec.segments,
        heightScale: spec.heightScale,
        baseHeight: spec.baseHeight,
        seed: spec.seed,
        octaves: spec.octaves,
        frequency: spec.frequency,
        lacunarity: spec.lacunarity,
        persistence: spec.persistence,
        flatShading: spec.flatShading,
        carvePath: spec.carvePath,
        carveWidth: spec.carveWidth,
        carveDepth: spec.carveDepth,
        bankFalloff: spec.bankFalloff,
        elevationColors: spec.elevationColors,
        ...(spec.terrain || {}),
      };
      const tSpec = normalizeWebgl3dTerrainSpec(mergedTerrain, quality?.mode);
      const tBuf = buildTerrainHeightmapBuffers(tSpec);
      const tGeom = new THREE.BufferGeometry();
      tGeom.setAttribute('position', new THREE.BufferAttribute(tBuf.positions, 3));
      tGeom.setAttribute('uv', new THREE.BufferAttribute(tBuf.uvs, 2));
      if (tBuf.colors) {
        tGeom.setAttribute('color', new THREE.BufferAttribute(tBuf.colors, 3));
      }
      tGeom.setIndex(new THREE.BufferAttribute(tBuf.indices, 1));
      tGeom.computeVertexNormals();
      return tGeom;
    }
    case 'ribbonPath': {
      const mergedRibbon: Webgl3dRibbonPathSpec = {
        path: spec.path,
        width: spec.width,
        segments: spec.segments,
        tubularSegments: spec.tubularSegments,
        bankOffset: spec.bankOffset,
        yOffset: spec.yOffset,
        uvFlowScale: spec.uvFlowScale,
        closed: spec.closed,
        tension: spec.tension,
        ...(spec.ribbonPath || {}),
      };
      const rSpec = normalizeWebgl3dRibbonPathSpec(mergedRibbon, quality?.mode);
      const normPts = normalizeWebgl3dTubePath(mergedRibbon.path);
      const ctrlVecs = normPts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      const curve = new THREE.CatmullRomCurve3(ctrlVecs, rSpec.closed, 'catmullrom', rSpec.tension);
      const sampleCount = rSpec.segments + 1;
      const sampledPts: Array<[number, number, number]> = [];
      const sampledTans: Array<[number, number, number]> = [];
      const tmpP = new THREE.Vector3();
      const tmpT = new THREE.Vector3();
      for (let si = 0; si < sampleCount; si++) {
        const u = si / rSpec.segments;
        curve.getPointAt(u, tmpP);
        curve.getTangentAt(u, tmpT);
        sampledPts.push([tmpP.x, tmpP.y, tmpP.z]);
        sampledTans.push([tmpT.x, tmpT.y, tmpT.z]);
      }
      const rBuf = buildRibbonPathStripBuffers(sampledPts, sampledTans, rSpec);
      const rGeom = new THREE.BufferGeometry();
      rGeom.setAttribute('position', new THREE.BufferAttribute(rBuf.positions, 3));
      rGeom.setAttribute('normal', new THREE.BufferAttribute(rBuf.normals, 3));
      rGeom.setAttribute('uv', new THREE.BufferAttribute(rBuf.uvs, 2));
      rGeom.setIndex(new THREE.BufferAttribute(rBuf.indices, 1));
      return rGeom;
    }
    case 'box':
    default: {
      const rawBoxSegs = clothSegmentsOverride
        ? clamp(clothSegmentsOverride, 2, 16)
        : isFiniteNum(spec.segments)
          ? clamp(Math.round(spec.segments), 1, 16)
          : 1;
      const boxSegs = clothSegmentsOverride ? lod(rawBoxSegs, 2) : rawBoxSegs;
      return new THREE.BoxGeometry(
        isFiniteNum(spec.width) ? Math.max(0.01, spec.width) : arr ? arr[0] : s,
        isFiniteNum(spec.height) ? Math.max(0.01, spec.height) : arr ? arr[1] : s,
        isFiniteNum(spec.depth) ? Math.max(0.01, spec.depth) : arr ? arr[2] : s,
        boxSegs,
        boxSegs,
        1,
      );
    }
  }
}

export function resolveWebgl3dCanvasMaterialFlags(params: {
  hasCanvasTex: boolean;
  canvasSpec: NormalizedWebgl3dCanvasMap;
  materialTransparent?: boolean;
  materialPolygonOffset?: boolean;
  txTransparent: boolean;
  txDepthWrite: boolean;
}): {
  isExplicitOpaqueCanvas: boolean;
  isAlphaCutoutCanvas: boolean;
  isTransparentCanvasDecal: boolean;
  transparent: boolean;
  depthWrite: boolean;
  alphaTest: number;
  polygonOffset: boolean;
} {
  const { hasCanvasTex, canvasSpec, materialTransparent, materialPolygonOffset, txTransparent, txDepthWrite } = params;
  const isExplicitOpaqueCanvas = Boolean(
    hasCanvasTex &&
      canvasSpec.backgroundColor !== null &&
      !canvasSpec.transparent &&
      !canvasSpec.alphaCutout,
  );
  const isAlphaCutoutCanvas = Boolean(
    hasCanvasTex &&
      !isExplicitOpaqueCanvas &&
      (canvasSpec.alphaCutout || materialTransparent === false || !canvasSpec.transparent),
  );
  const isTransparentCanvasDecal = Boolean(
    hasCanvasTex && canvasSpec.transparent && !isAlphaCutoutCanvas && !isExplicitOpaqueCanvas,
  );
  const polygonOffset =
    materialPolygonOffset === true ||
    ((isTransparentCanvasDecal || isAlphaCutoutCanvas) && materialPolygonOffset !== false);
  const transparent =
    isExplicitOpaqueCanvas || isAlphaCutoutCanvas
      ? false
      : txTransparent || isTransparentCanvasDecal;
  const depthWrite =
    isExplicitOpaqueCanvas || isAlphaCutoutCanvas
      ? true
      : isTransparentCanvasDecal
        ? false
        : txDepthWrite;
  const alphaTest = isTransparentCanvasDecal || isAlphaCutoutCanvas ? 0.05 : 0;
  return {
    isExplicitOpaqueCanvas,
    isAlphaCutoutCanvas,
    isTransparentCanvasDecal,
    transparent,
    depthWrite,
    alphaTest,
    polygonOffset,
  };
}

function buildMaterial(
  THREE: typeof ThreeNS,
  spec: Webgl3dMaterialSpec | undefined,
  disposables: Array<{ dispose: () => void }>,
  opts?: {
    isSoftwareGl?: boolean;
    isDraft?: boolean;
    maxAnisotropy?: number;
    canvasMapCounter?: { count: number };
    logicalCanvasMapCounter?: { count: number };
    emissiveRimCounter?: { count: number };
    atlasRegistry?: Map<string, { baseTex: ThreeNS.CanvasTexture }>;
    transparentCanvas?: boolean;
    maxCanvasMapsGpu?: number;
    maxLogicalCanvasMaps?: number;
    maxCanvasTexSize?: number;
    atlasCanvasSize?: number;
    animatedCanvasMaps?: AnimatedCanvasMapHandle[];
    animatedCanvasMapCounter?: { count: number };
    maxAnimatedCanvasMaps?: number;
    onAnimatedCanvasCapWarning?: (msg: string) => void;
    vfxTimeUniforms?: Array<{ value: number }>;
    qualityMode?: string | null;
    assetLibraryMedia?: Record<string, unknown> | null;
    textureMapCounter?: { count: number };
    onTextureUpdated?: () => void;
  },
): ThreeNS.Material {
  const m = spec || {};
  const vfxShaderSpec = normalizeWebgl3dVfxShader(m.vfxShader);
  if (vfxShaderSpec.enabled) {
    const built = buildVfxShaderMaterial(THREE, vfxShaderSpec, {
      transparentCanvas: Boolean(opts?.transparentCanvas),
    });
    opts?.vfxTimeUniforms?.push(built.timeUniform);
    disposables.push(built.material);
    return built.material;
  }
  const volumetricBeamSpec = normalizeWebgl3dVolumetricBeam(m.volumetricBeam);
  if (volumetricBeamSpec.enabled) {
    const beamMat = buildVolumetricBeamMaterial(THREE, volumetricBeamSpec, {
      transparentCanvas: Boolean(opts?.transparentCanvas),
    });
    disposables.push(beamMat);
    return beamMat;
  }
  const sheen = clamp(isFiniteNum(m.sheen) ? m.sheen : 0, 0, 1);
  const sheenRoughness = clamp(isFiniteNum(m.sheenRoughness) ? m.sheenRoughness : 0.5, 0, 1);
  const sheenColor = sanitizeHex(m.sheenColor, '#FFFFFF');
  const thickness = clamp(isFiniteNum(m.thickness) ? m.thickness : 0.5, 0, 5);
  const hasIor = isFiniteNum(m.ior);
  const ior = clamp(hasIor ? m.ior! : 1.5, 1.0, 2.333);

  const baseColorHex = sanitizeHex(m.color, '#CBD5E1');
  const tx = resolveWebgl3dTransmissionParams(m, baseColorHex, Boolean(opts?.isSoftwareGl));
  const usePhysical =
    tx.clearcoat > 0.01 ||
    sheen > 0.01 ||
    tx.effectiveTransmission > 0.01 ||
    tx.isTransmissive ||
    hasIor;

  const maxCanvasGpu = opts?.maxCanvasMapsGpu ?? WEBGL3D_MAX_CANVAS_MAPS_GPU;
  const maxCanvasLogical = opts?.maxLogicalCanvasMaps ?? WEBGL3D_MAX_LOGICAL_CANVAS_MAPS;
  const atlasCanvasSize = opts?.atlasCanvasSize ?? WEBGL3D_ATLAS_CANVAS_SIZE;
  const canvasSpec = normalizeWebgl3dCanvasMap(m.canvasMap, {
    isDraft: opts?.isDraft,
    maxTexSize: opts?.maxCanvasTexSize,
  });
  const canAttachLogicalCanvasMap =
    !opts?.logicalCanvasMapCounter ||
    opts.logicalCanvasMapCounter.count < maxCanvasLogical;
  const atlasEntry =
    canvasSpec.enabled && canAttachLogicalCanvasMap && canvasSpec.atlasId && opts?.atlasRegistry
      ? opts.atlasRegistry.get(canvasSpec.atlasId) ?? null
      : null;
  let canvasTexSet: {
    map: ThreeNS.CanvasTexture | null;
    bumpMap?: ThreeNS.CanvasTexture | null;
    roughnessMap?: ThreeNS.CanvasTexture | null;
    canvas?: HTMLCanvasElement;
    ctx?: CanvasRenderingContext2D;
  };
  if (atlasEntry) {
    const slotTf = getAtlasSlotTransform(canvasSpec.atlasSlot);
    const halfTexel = 0.5 / atlasCanvasSize;
    const subTex = atlasEntry.baseTex.clone();
    subTex.source = atlasEntry.baseTex.source;
    subTex.colorSpace = THREE.SRGBColorSpace;
    subTex.flipY = true;
    subTex.wrapS = THREE.ClampToEdgeWrapping;
    subTex.wrapT = THREE.ClampToEdgeWrapping;
    subTex.repeat.set(slotTf.uvRepeatX - halfTexel * 2, slotTf.uvRepeatY - halfTexel * 2);
    subTex.offset.set(slotTf.uvOffsetX + halfTexel, slotTf.uvOffsetY + halfTexel);
    subTex.updateMatrix();
    subTex.needsUpdate = true;
    disposables.push(subTex);
    canvasTexSet = { map: subTex };
    if (opts?.logicalCanvasMapCounter) {
      opts.logicalCanvasMapCounter.count += 1;
    }
  } else {
    const canAttachCanvasMap =
      canvasSpec.enabled &&
      canAttachLogicalCanvasMap &&
      (!opts?.canvasMapCounter || opts.canvasMapCounter.count < maxCanvasGpu);
    canvasTexSet = canAttachCanvasMap
      ? buildProceduralCanvasTextureSet(THREE, canvasSpec, opts?.maxAnisotropy ?? 4, disposables)
      : { map: null };
    if (canvasTexSet.map) {
      if (opts?.canvasMapCounter) {
        opts.canvasMapCounter.count += 1;
      }
      if (opts?.logicalCanvasMapCounter) {
        opts.logicalCanvasMapCounter.count += 1;
      }
      if (
        canvasSpec.animated &&
        canvasTexSet.canvas &&
        canvasTexSet.ctx &&
        opts?.animatedCanvasMaps &&
        opts?.animatedCanvasMapCounter
      ) {
        const maxAnim = opts.maxAnimatedCanvasMaps ?? 0;
        if (opts.animatedCanvasMapCounter.count < maxAnim) {
          opts.animatedCanvasMaps.push({
            spec: canvasSpec,
            canvas: canvasTexSet.canvas,
            ctx: canvasTexSet.ctx,
            texture: canvasTexSet.map,
            lastFrameKey:
              canvasSpec.hasAudioDrive || canvasSpec.stateKeyframes.length > 0
                ? ''
                : computeAnimatedCanvasMapFrameKey(canvasSpec, 0, 0, '', 0),
            renderCount: 0,
            uploadCount: 0,
          });
          opts.animatedCanvasMapCounter.count += 1;
        } else {
          opts.onAnimatedCanvasCapWarning?.(
            `Animated canvasMap cap (${maxAnim}) exceeded; falling back to frame-0 static texture.`,
          );
        }
      }
    }
  }
  const canvasTex = canvasTexSet.map;

  const noiseSpec = normalizeWebgl3dProceduralNoise(m.proceduralNoise, baseColorHex, tx.roughness);
  const noiseMaps =
    !canvasTex && noiseSpec.enabled
      ? buildProceduralNoiseTextures(THREE, noiseSpec, opts?.maxAnisotropy ?? 4, disposables)
      : {};

  const dispObj = m.displacementMap && typeof m.displacementMap === 'object' ? m.displacementMap : null;
  const wantsDisp = Boolean(m.displacementMap);
  const dispTex = wantsDisp
    ? buildProceduralDisplacementTexture(
        THREE,
        isFiniteNum(dispObj?.seed) ? dispObj!.seed! : 1.7,
        clamp(isFiniteNum(dispObj?.frequency) ? dispObj!.frequency! : 2.0, 0.5, 8),
      )
    : null;
  if (dispTex) disposables.push(dispTex);

  const dispScale = clamp(
    isFiniteNum(m.displacementScale)
      ? m.displacementScale
      : isFiniteNum(dispObj?.scale)
        ? dispObj!.scale!
        : 0.12,
    0,
    1.5,
  );

  const texMaps = m.textureMaps
    ? buildMaterialTextureMaps(THREE, m.textureMaps, {
        qualityMode: opts?.qualityMode,
        maxAnisotropy: opts?.maxAnisotropy ?? 4,
        assetLibraryMedia: opts?.assetLibraryMedia,
        disposables,
        counter: opts?.textureMapCounter,
        onTextureUpdated: opts?.onTextureUpdated,
        onDiagnostic: (msg) =>
          recordWebgl3dRuntimeError({
            scope: 'material',
            itemId: String(m.id ?? 'textureMaps'),
            error: msg,
          }),
      })
    : null;
  const albedoMap = texMaps?.albedoMap ?? canvasTex ?? noiseMaps.albedoTex;
  const canvasFlags = resolveWebgl3dCanvasMaterialFlags({
    hasCanvasTex: Boolean(canvasTex),
    canvasSpec,
    materialTransparent: m.transparent,
    materialPolygonOffset: m.polygonOffset,
    txTransparent: tx.transparent,
    txDepthWrite: tx.depthWrite,
  });
  const usePolygonOffset = canvasFlags.polygonOffset;
  const effectiveTransparent = canvasFlags.transparent;
  const effectiveDepthWrite = canvasFlags.depthWrite;
  const effectiveAlphaTest = canvasFlags.alphaTest;
  const resolvedFog = resolveWebgl3dMaterialFog(m);
  const resolvedEmissive = sanitizeHex(m.emissive, '#000000');
  const resolvedEmissiveIntensity = clamp(isFiniteNum(m.emissiveIntensity) ? m.emissiveIntensity : 0, 0, 3);
  const resolvedSide = tx.doubleSide ? THREE.DoubleSide : THREE.FrontSide;

  const rimSpec = normalizeWebgl3dEmissiveRim(m.rimLight !== undefined ? m.rimLight : m.emissiveRim);
  const attachRimIfAllowed = (targetMat: ThreeNS.Material) => {
    if (!rimSpec.enabled) return;
    if (opts?.emissiveRimCounter && opts.emissiveRimCounter.count >= WEBGL3D_MAX_EMISSIVE_RIMS) {
      return;
    }
    attachEmissiveRimToMaterial(THREE, targetMat, rimSpec);
    if (opts?.emissiveRimCounter) opts.emissiveRimCounter.count += 1;
  };
  const surfaceNoiseSpec = normalizeWebgl3dSurfaceNoise(m.surfaceNoise);

  const effectiveBumpMap = canvasTexSet.bumpMap ?? noiseMaps.bumpTex;
  const effectiveBumpScale = canvasTexSet.bumpMap ? canvasSpec.bump.scale : noiseSpec.bumpScale;
  const effectiveRoughnessMap = texMaps?.roughnessMap ?? canvasTexSet.roughnessMap ?? noiseMaps.roughnessTex;

  if (typeof m.shaderMode === 'string' && m.shaderMode.trim().toLowerCase() === 'toon') {
    const toonMat = buildToonMaterial(
      THREE,
      {
        color: albedoMap ? '#FFFFFF' : tx.surfaceColor,
        emissive: resolvedEmissive,
        emissiveIntensity: resolvedEmissiveIntensity,
        fog: resolvedFog,
        transparent: effectiveTransparent,
        opacity: tx.opacity,
        depthWrite: effectiveDepthWrite,
        side: resolvedSide,
        wireframe: m.wireframe === true,
        map: albedoMap,
        bumpMap: effectiveBumpMap,
        bumpScale: effectiveBumpScale,
        displacementMap: dispTex ?? undefined,
        displacementScale: dispScale,
        polygonOffset: usePolygonOffset,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        alphaTest: effectiveAlphaTest,
        toonSteps: m.toonSteps,
        toonBands: m.toonBands,
      },
      disposables,
    );
    if (texMaps?.normalMap && 'normalMap' in toonMat) {
      (toonMat as ThreeNS.MeshToonMaterial).normalMap = texMaps.normalMap;
      (toonMat as ThreeNS.MeshToonMaterial).normalScale.set(
        texMaps.spec.normalScale,
        texMaps.spec.normalScale,
      );
    }
    attachRimIfAllowed(toonMat);
    if (surfaceNoiseSpec.enabled) {
      attachSurfaceNoiseToMaterial(THREE, toonMat, surfaceNoiseSpec);
    }
    return toonMat;
  }

  const common: ThreeNS.MeshStandardMaterialParameters = {
    color: albedoMap ? '#FFFFFF' : tx.surfaceColor,
    roughness: effectiveRoughnessMap ? 1.0 : tx.roughness,
    metalness: tx.metalness,
    emissive: resolvedEmissive,
    emissiveIntensity: resolvedEmissiveIntensity,
    fog: resolvedFog,
    transparent: effectiveTransparent,
    opacity: tx.opacity,
    depthWrite: effectiveDepthWrite,
    side: resolvedSide,
    envMapIntensity: tx.envMapIntensity,
    wireframe: m.wireframe === true,
    ...(usePolygonOffset ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : {}),
    ...(effectiveAlphaTest > 0 ? { alphaTest: effectiveAlphaTest } : {}),
    ...(albedoMap ? { map: albedoMap } : {}),
    ...(texMaps?.normalMap
      ? {
          normalMap: texMaps.normalMap,
          normalScale: new THREE.Vector2(texMaps.spec.normalScale, texMaps.spec.normalScale),
        }
      : {}),
    ...(effectiveBumpMap ? { bumpMap: effectiveBumpMap, bumpScale: effectiveBumpScale } : {}),
    ...(effectiveRoughnessMap ? { roughnessMap: effectiveRoughnessMap } : {}),
    ...(dispTex ? { displacementMap: dispTex, displacementScale: dispScale } : {}),
  };

  const mat = usePhysical
    ? new THREE.MeshPhysicalMaterial({
        ...common,
        clearcoat: tx.clearcoat,
        clearcoatRoughness: tx.clearcoatRoughness,
        sheen,
        sheenColor,
        sheenRoughness,
        transmission: tx.effectiveTransmission,
        thickness,
        ior,
        ...(tx.isTransmissive
          ? {
              attenuationColor: new THREE.Color(tx.attenuationColor),
              attenuationDistance: tx.attenuationDistance,
            }
          : {}),
      })
    : new THREE.MeshStandardMaterial(common);
  attachRimIfAllowed(mat);
  if (surfaceNoiseSpec.enabled) {
    attachSurfaceNoiseToMaterial(THREE, mat, surfaceNoiseSpec);
  }
  disposables.push(mat);
  return mat;
}

function updateLiveDofFocusDistance(
  state: SharedWebgl3dState,
  focusMeshId: string | null,
): number | null {
  if (
    !state.scene ||
    !state.camera ||
    !focusMeshId ||
    !state.bloomComposer?.isHdrPipeline ||
    !state.bloomComposer.setFocusDistance
  ) {
    return null;
  }
  const focusGroup = state.meshIdToPivotGroup.get(focusMeshId);
  if (!focusGroup) return null;
  state.scene.updateMatrixWorld(true);
  focusGroup.getWorldPosition(state.scratchVecA);
  const dist = state.camera.position.distanceTo(state.scratchVecA);
  state.bloomComposer.setFocusDistance(dist);
  return dist;
}

function resolveToneMappingParams(
  config: NormalizedWebgl3dConfig,
): { mode: 'default' | 'none' | 'aces'; exposure: number } {
  if (config.toneMapping.mode === 'none') {
    return { mode: 'none', exposure: config.toneMapping.exposure ?? 1.0 };
  }
  if (config.toneMapping.mode === 'aces') {
    return { mode: 'aces', exposure: config.toneMapping.exposure ?? 1.0 };
  }
  if (config.toneMapping.exposure !== null) {
    return { mode: 'default', exposure: config.toneMapping.exposure };
  }
  if (config.skyEnabled || config.hasExplicitSkyExposure) {
    return { mode: 'default', exposure: config.skyExposure };
  }
  return { mode: 'default', exposure: 1.05 };
}

function applyToneMappingToRenderer(
  state: SharedWebgl3dState,
  config: NormalizedWebgl3dConfig,
): void {
  const { THREE, renderer } = state;
  const resolved = resolveToneMappingParams(config);
  if (resolved.mode === 'none') {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.toneMappingExposure = resolved.exposure;
  } else {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = resolved.exposure;
  }
}

function buildSharedInstanceShadowTexture(
  THREE: typeof ThreeNS,
  disposables: Array<{ dispose: () => void }>,
): ThreeNS.Texture {
  if (typeof document !== 'undefined') {
    const cvs = document.createElement('canvas');
    cvs.width = 64;
    cvs.height = 64;
    const ctx = cvs.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.55, 'rgba(255,255,255,0.45)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(cvs);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    disposables.push(tex);
    return tex;
  }
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - half) / half;
      const dy = (y + 0.5 - half) / half;
      const r2 = Math.min(1, dx * dx + dy * dy);
      const a = Math.round(Math.pow(1 - r2, 2) * 255);
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = a;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  disposables.push(tex);
  return tex;
}

function rebuildScene(
  state: SharedWebgl3dState,
  config: NormalizedWebgl3dConfig,
  backW: number,
  backH: number,
  shotId?: string,
  assetLibraryMedia?: Record<string, unknown> | null,
): void {
  const { THREE, renderer } = state;
  disposeActiveSceneGraph(state);

  const terrainSampler = extractMountedTerrainSampler(
    config.meshes as unknown as Array<Record<string, unknown>>,
    config.quality.enabled ? config.quality.mode : null,
  );
  state.activeTerrain = terrainSampler;
  state.activeWorldBackgroundColor = config.backgroundColor;

  const scene = new THREE.Scene();
  const sceneClipPlanes: ThreeNS.Plane[] = [];
  let totalClipPlaneHandles = 0;
  const registerClipPlane = (cpSpec: NormalizedWebgl3dClipPlane): ThreeNS.Plane | null => {
    if (totalClipPlaneHandles >= WEBGL3D_MAX_SHOT_CLIP_PLANES) return null;
    const plane = new THREE.Plane(
      new THREE.Vector3(cpSpec.normal[0], cpSpec.normal[1], cpSpec.normal[2]),
      cpSpec.constant,
    );
    let helperMesh: ThreeNS.Mesh | null = null;
    if (cpSpec.helper.visible) {
      const hGeo = new THREE.PlaneGeometry(cpSpec.helper.size, cpSpec.helper.size);
      const hMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(cpSpec.helper.color),
        opacity: cpSpec.helper.opacity,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        clippingPlanes: [],
      });
      helperMesh = new THREE.Mesh(hGeo, hMat);
      helperMesh.position.set(
        -cpSpec.normal[0] * cpSpec.constant,
        -cpSpec.normal[1] * cpSpec.constant,
        -cpSpec.normal[2] * cpSpec.constant,
      );
      helperMesh.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(cpSpec.normal[0], cpSpec.normal[1], cpSpec.normal[2]),
      );
      scene.add(helperMesh);
      state.disposables.push(hGeo, hMat);
    }
    state.activeClipPlanes.push({ spec: cpSpec, plane, helperMesh });
    totalClipPlaneHandles += 1;
    return plane;
  };
  for (let ci = 0; ci < config.clipPlanes.length; ci++) {
    const p = registerClipPlane(config.clipPlanes[ci]);
    if (p) sceneClipPlanes.push(p);
  }
  const hasAnyMeshClip = config.meshes.some(
    (m) =>
      (m.clipPlane !== undefined && m.clipPlane !== false) ||
      (Array.isArray(m.clipPlanes) && m.clipPlanes.length > 0),
  );
  renderer.localClippingEnabled = sceneClipPlanes.length > 0 || hasAnyMeshClip;
  const sceneWantsClipDoubleSide = config.clipPlanes.some((cp) => cp.doubleSide);

  renderer.setClearColor(new THREE.Color(config.backgroundColor), config.transparent ? 0 : 1);
  if (!config.transparent) {
    scene.background = new THREE.Color(config.backgroundColor);
  }
  if (config.fogEnabled) {
    scene.fog = new THREE.FogExp2(config.fogColor, config.fogDensity);
  }

  applyToneMappingToRenderer(state, config);
  // Optional RoomEnvironment IBL (strictly opt-in via environment / ibl / mood preset)
  const useRoomIbl = config.environment.enabled && config.environment.preset === 'room';
  if (useRoomIbl && cachedRoomEnvCtor) {
    try {
      const envRt = buildRoomEnvironmentTarget(
        THREE,
        renderer,
        cachedRoomEnvCtor,
        config.environment.blur,
      );
      if (envRt) {
        state.envRenderTarget = envRt;
        state.envTexture = envRt.texture;
        scene.environment = envRt.texture;
        if ('environmentIntensity' in scene) {
          (scene as ThreeNS.Scene & { environmentIntensity: number }).environmentIntensity =
            config.environment.intensity;
        }
      }
    } catch (envErr) {
      recordWebgl3dRuntimeError({ scope: 'render', shotId, itemId: 'roomEnvironment', error: envErr });
      console.error('[OmniFlow webgl_3d] RoomEnvironment IBL failed; continuing without IBL:', envErr);
    }
  }

  if (config.skyEnabled) {
    const skyTex = buildProceduralSkyTexture(
      THREE,
      config.skyTopColor,
      config.skyHorizonColor,
      config.skyBottomColor,
    );
    const isDraftSky = config.quality.enabled && config.quality.mode === 'draft';
    const shouldBakeSkyEnv =
      config.skyGenerateEnvMap === true
        ? !isDraftSky && !state.isSoftwareGl
        : config.skyGenerateEnvMap === false
          ? false
          : true;
    if (skyTex) {
      state.disposables.push(skyTex);
      if (!state.envRenderTarget && shouldBakeSkyEnv) {
        const pmrem = new THREE.PMREMGenerator(renderer);
        let envRt: ThreeNS.WebGLRenderTarget | null = null;
        try {
          if (config.skyGenerateEnvMap === true && config.skyDome.enabled && !config.transparent) {
            // Sky-synced one-time PMREM bake from the actual sky dome scene (disposed cleanly on rebuild/teardown)
            const skyScene = new THREE.Scene();
            const skyTempDisposables: Array<{ dispose: () => void }> = [];
            const bakeDome = buildSkyDomeMesh(THREE, config, skyTempDisposables);
            skyScene.add(bakeDome.mesh);
            envRt = pmrem.fromScene(skyScene, 0.04);
            for (const d of skyTempDisposables) {
              try {
                d.dispose();
              } catch {
                // Ignore temp disposal error
              }
            }
            skyScene.clear();
          } else {
            envRt = pmrem.fromEquirectangular(skyTex);
          }
          if (envRt) {
            state.envRenderTarget = envRt;
            state.envTexture = envRt.texture;
            scene.environment = envRt.texture;
            if ('environmentIntensity' in scene) {
              (scene as ThreeNS.Scene & { environmentIntensity: number }).environmentIntensity =
                config.skyEnvIntensity !== null
                  ? config.skyEnvIntensity
                  : clamp(config.skyExposure * 0.72, 0.25, 1.4);
            }
          }
        } catch (pmremErr) {
          if (envRt) {
            try {
              envRt.dispose();
            } catch {
              // ignore
            }
          }
          recordWebgl3dRuntimeError({ scope: 'render', shotId, itemId: 'skyPMREM', error: pmremErr });
        } finally {
          pmrem.dispose();
        }
      }
      // Keep explicit dark `backgroundColor` intact when authored; use sky texture as backdrop only if distinct gradient colors are supplied.
      const skyIsFlatBg =
        config.skyTopColor === config.backgroundColor &&
        config.skyHorizonColor === config.backgroundColor &&
        config.skyBottomColor === config.backgroundColor;
      if (!config.transparent && !skyIsFlatBg) {
        scene.background = skyTex;
      }
    }
    if (config.skyDome.enabled && !config.transparent) {
      const dome = buildSkyDomeMesh(THREE, config, state.disposables);
      scene.add(dome.mesh);
      state.skyDomeMesh = dome.mesh;
      state.skyDomeTimeUniform = dome.timeUniform;
    }
  }

  // Camera
  const camera = new THREE.PerspectiveCamera(
    config.cameraFov,
    backW / Math.max(1, backH),
    0.1,
    config.cameraFar,
  );
  camera.position.set(config.cameraPos[0], config.cameraPos[1], config.cameraPos[2]);
  camera.lookAt(config.cameraTarget[0], config.cameraTarget[1], config.cameraTarget[2]);

  // Lights: preserve explicit empty array `lights: []` for emissive-only scenes;
  // use neutral studio 3-point defaults only when `lights` is omitted.
  const lightSpecs: Webgl3dLightSpec[] = config.hasExplicitLights
    ? config.lights
    : [
        { type: 'hemisphere', color: '#E2E8F0', groundColor: '#1E293B', intensity: 0.7 },
        { type: 'directional', color: '#FFFBEB', intensity: 1.8, position: [5, 8, 6] },
        { type: 'point', color: '#38BDF8', intensity: 0.9, position: [-5, 3, -3] },
      ];

  const tierCaps = resolveWebgl3dTierCaps(
    config.quality.enabled ? config.quality.mode : null,
    config.mergeStatic,
    state.isSoftwareGl,
  );
  if (tierCaps.demotedFromUltra && tierCaps.diagnostic) {
    console.warn(`[OmniFlow webgl_3d] ${tierCaps.diagnostic}`);
  }
  const shadowLightIndices = new Set(
    resolveWebgl3dShadowLightIndices(lightSpecs, tierCaps.maxShadowLights),
  );
  const primaryShadowIdx = shadowLightIndices.size > 0 ? Array.from(shadowLightIndices)[0] : -1;
  const shadowMapSize = tierCaps.demotedFromUltra
    ? tierCaps.shadowMapSize
    : config.quality.enabled
      ? config.quality.shadowMapSize
      : 512;
  const allowShadowsThisScene = !state.isSoftwareGl && config.quality.allowShadows && shadowMapSize > 0;
  state.allowShadowsThisScene = allowShadowsThisScene;
  for (let li = 0; li < lightSpecs.length; li++) {
    const ls = lightSpecs[li];
    const col = sanitizeHex(ls.color, '#FFFFFF');
    const groundCol = ls.type === 'hemisphere' ? sanitizeHex(ls.groundColor, '#1E293B') : null;
    const intensity = clamp(isFiniteNum(ls.intensity) ? ls.intensity : 1, 0, 12);
    const pos = toVec3Tuple(ls.position, [4, 6, 4]);
    const shouldCastShadow = allowShadowsThisScene && shadowLightIndices.has(li);
    const pulseSpec = normalizeWebgl3dLightPulse(ls.pulse);
    const flickerSpec = normalizeWebgl3dLightFlicker(ls.flicker);
    let createdLight: ThreeNS.Light;
    let storedPos: [number, number, number] | null = null;
    switch (ls.type) {
      case 'ambient':
        createdLight = new THREE.AmbientLight(col, intensity);
        break;
      case 'hemisphere':
        createdLight = new THREE.HemisphereLight(col, groundCol ?? '#1E293B', intensity);
        break;
      case 'point': {
        const dist = clamp(isFiniteNum(ls.distance) ? ls.distance : 60, 0, 200);
        const decay = clamp(isFiniteNum(ls.decay) ? ls.decay : 2, 0, 4);
        const pl = new THREE.PointLight(col, intensity, dist, decay);
        pl.position.set(pos[0], pos[1], pos[2]);
        storedPos = [pos[0], pos[1], pos[2]];
        if (shouldCastShadow) {
          pl.castShadow = true;
          pl.shadow.mapSize.set(shadowMapSize, shadowMapSize);
          pl.shadow.bias = -0.0005;
        }
        createdLight = pl;
        break;
      }
      case 'spot': {
        const dist = clamp(isFiniteNum(ls.distance) ? ls.distance : 80, 0, 200);
        const decay = clamp(isFiniteNum(ls.decay) ? ls.decay : 2, 0, 4);
        const sl = new THREE.SpotLight(col, intensity, dist, Math.PI / 5, 0.5, decay);
        sl.position.set(pos[0], pos[1], pos[2]);
        storedPos = [pos[0], pos[1], pos[2]];
        if (shouldCastShadow) {
          sl.castShadow = true;
          sl.shadow.mapSize.set(shadowMapSize, shadowMapSize);
          sl.shadow.bias = -0.0005;
          sl.shadow.normalBias = 0.02;
        }
        createdLight = sl;
        break;
      }
      case 'directional':
      default: {
        const dl = new THREE.DirectionalLight(col, intensity);
        dl.position.set(pos[0], pos[1], pos[2]);
        storedPos = [pos[0], pos[1], pos[2]];
        if (shouldCastShadow) {
          dl.castShadow = true;
          dl.shadow.mapSize.set(shadowMapSize, shadowMapSize);
          dl.shadow.bias = -0.0005;
          dl.shadow.normalBias = 0.02;
        }
        createdLight = dl;
        break;
      }
    }
    scene.add(createdLight);
    let animEntry: AnimatedWebgl3dLight | null = null;
    if (pulseSpec.enabled || flickerSpec.enabled) {
      animEntry = {
        light: createdLight,
        baseIntensity: intensity,
        baseColorHex: col,
        pulse: pulseSpec,
        flicker: flickerSpec,
        scratchColor: new THREE.Color(col),
      };
      state.animatedLights.push(animEntry);
    }
    state.baseLights.push({
      light: createdLight,
      baseIntensity: intensity,
      baseColorHex: col,
      baseGroundHex: groundCol,
      basePos: storedPos,
      animEntry,
    });
  }

  const maxAniso = renderer.capabilities?.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4;
  let primarySunDir: [number, number, number] = [5, 8, 6];
  if (
    primaryShadowIdx >= 0 &&
    (!lightSpecs[primaryShadowIdx]?.type || lightSpecs[primaryShadowIdx]?.type === 'directional')
  ) {
    primarySunDir = toVec3Tuple(lightSpecs[primaryShadowIdx].position, [5, 8, 6]);
  } else {
    for (const ls of lightSpecs) {
      if (!ls.type || ls.type === 'directional') {
        primarySunDir = toVec3Tuple(ls.position, [5, 8, 6]);
        break;
      }
    }
  }

  // Materials map + optional 2×2 shared canvasMap texture atlas registry
  const disableTransmission = state.isSoftwareGl || !config.quality.allowTransmission;
  const isDraftMode = config.quality.enabled && config.quality.mode === 'draft';
  const canvasMapCounter = { count: 0 };
  const logicalCanvasMapCounter = { count: 0 };
  const animatedCanvasMapCounter = { count: 0 };
  const maxAnimatedCanvasMaps = resolveWebgl3dAnimatedCanvasMapCap(
    config.quality.mode,
    state.isSoftwareGl,
  );
  const onAnimatedCanvasCapWarning = (msg: string) => {
    recordWebgl3dRuntimeError({ scope: 'material', shotId, itemId: 'canvasMap.animated', error: msg });
    console.warn(`[OmniFlow webgl_3d] ${msg}`);
  };
  const emissiveRimCounter = { count: 0 };
  const textureMapCounter = { count: 0 };
  const atlasRegistry = new Map<string, { baseTex: ThreeNS.CanvasTexture }>();
  if (typeof document !== 'undefined') {
    const atlasBuckets = new Map<string, NormalizedWebgl3dCanvasMap[]>();
    const collectAtlasSpec = (rawCanvas: Webgl3dCanvasMapSpec | undefined) => {
      if (!rawCanvas || typeof rawCanvas !== 'object') return;
      const spec = normalizeWebgl3dCanvasMap(rawCanvas, {
        isDraft: isDraftMode,
        maxTexSize: tierCaps.maxCanvasTexSize,
      });
      if (!spec.enabled || !spec.atlasId) return;
      let list = atlasBuckets.get(spec.atlasId);
      if (!list) {
        list = [];
        atlasBuckets.set(spec.atlasId, list);
      }
      list.push(spec);
    };
    for (let i = 0; i < config.materials.length; i++) {
      collectAtlasSpec(config.materials[i]?.canvasMap);
    }
    for (let i = 0; i < config.meshes.length; i++) {
      collectAtlasSpec(config.meshes[i]?.material?.canvasMap);
    }
    const tileScaleFactor = tierCaps.atlasTileSize / WEBGL3D_ATLAS_TILE_SIZE;
    for (const [atlasId, specs] of atlasBuckets.entries()) {
      if (canvasMapCounter.count >= tierCaps.maxCanvasMapsGpu) break;
      const cvs = document.createElement('canvas');
      cvs.width = tierCaps.atlasCanvasSize;
      cvs.height = tierCaps.atlasCanvasSize;
      const actx = cvs.getContext('2d');
      if (!actx) continue;
      for (let ti = 0; ti < specs.length; ti++) {
        const sp = specs[ti];
        const slotTf = getAtlasSlotTransform(sp.atlasSlot);
        actx.save();
        actx.translate(slotTf.pxX * tileScaleFactor, slotTf.pxY * tileScaleFactor);
        actx.beginPath();
        actx.rect(0, 0, tierCaps.atlasTileSize, tierCaps.atlasTileSize);
        actx.clip();
        if (sp.coordSpace === 'pixel' && sp.size !== tierCaps.atlasTileSize) {
          const tileScale = tierCaps.atlasTileSize / Math.max(1, sp.size);
          actx.scale(tileScale, tileScale);
          renderCanvasMapToContext(actx, sp);
        } else {
          renderCanvasMapToContext(actx, { ...sp, size: tierCaps.atlasTileSize });
        }
        actx.restore();
      }
      const baseTex = new THREE.CanvasTexture(cvs);
      baseTex.colorSpace = THREE.SRGBColorSpace;
      baseTex.wrapS = THREE.ClampToEdgeWrapping;
      baseTex.wrapT = THREE.ClampToEdgeWrapping;
      baseTex.anisotropy = Math.max(1, Math.min(4, maxAniso));
      baseTex.needsUpdate = true;
      state.disposables.push(baseTex);
      atlasRegistry.set(atlasId, { baseTex });
      canvasMapCounter.count += 1;
    }
  }
  const materialMap = state.materialMap;
  const materialSpecMap = state.materialSpecMap;
  materialMap.clear();
  materialSpecMap.clear();
  for (let i = 0; i < config.materials.length; i++) {
    const ms = config.materials[i];
    try {
      const mat = buildMaterial(THREE, ms, state.disposables, {
        isSoftwareGl: disableTransmission,
        isDraft: isDraftMode,
        maxAnisotropy: maxAniso,
        canvasMapCounter,
        logicalCanvasMapCounter,
        emissiveRimCounter,
        atlasRegistry,
        transparentCanvas: config.transparent,
        maxCanvasMapsGpu: tierCaps.maxCanvasMapsGpu,
        maxLogicalCanvasMaps: tierCaps.maxLogicalCanvasMaps,
        maxCanvasTexSize: tierCaps.maxCanvasTexSize,
        atlasCanvasSize: tierCaps.atlasCanvasSize,
        animatedCanvasMaps: state.animatedCanvasMaps,
        animatedCanvasMapCounter,
        maxAnimatedCanvasMaps,
        onAnimatedCanvasCapWarning,
        vfxTimeUniforms: state.vfxTimeUniforms,
        qualityMode: config.quality.enabled ? config.quality.mode : null,
        assetLibraryMedia,
        textureMapCounter,
      });
      if (ms.id) {
        materialMap.set(ms.id, mat);
        materialSpecMap.set(ms.id, ms);
      }
    } catch (err) {
      const matId = String(ms?.id ?? i);
      recordWebgl3dRuntimeError({ scope: 'material', shotId, itemId: matId, error: err });
      console.error(`[OmniFlow webgl_3d] Material "${matId}" build failed; skipping:`, err);
    }
  }

  // Post-FX composer decision:
  // 1) Opt-in Unified HDR Post-FX pipeline (`postProcess` / `camera.dof`) on HalfFloat-capable GPU scenes
  //    (supports both opaque and transparent hybridSandwich canvases).
  // 2) Legacy 0.5x EffectComposer (`bloom`-only) on capable opaque GPU scenes.
  // 3) Additive radial Sprite halos on draft, software GL, transparent legacy bloom, or missing addons.
  const effectivePostFxAddons =
    state.postFxAddonsOverride !== undefined ? state.postFxAddonsOverride : cachedPostFxAddons;
  const useUnifiedHdrPostPass =
    config.postProcess.useUnifiedHdrPipeline &&
    !state.isSoftwareGl &&
    state.supportsHalfFloatPostFx &&
    config.quality.allowSelectiveBloomPostPass &&
    !config.postProcess.bloom.forceFallback &&
    Boolean(effectivePostFxAddons?.ShaderPass);
  const useBloomPostPass =
    !useUnifiedHdrPostPass &&
    config.bloom.enabled &&
    !state.isSoftwareGl &&
    config.quality.allowSelectiveBloomPostPass &&
    !config.bloom.forceFallback &&
    !config.transparent &&
    !config.hybridSandwich.forceTransparent3d &&
    Boolean(effectivePostFxAddons);
  const useBloomSpriteFallback =
    config.postProcess.bloom.enabled && !useUnifiedHdrPostPass && !useBloomPostPass;
  let sharedBloomGlowTex: ThreeNS.CanvasTexture | null = null;
  let bloomSpriteCount = 0;

  // Two-pass procedural rig builder:
  // Pass 1 creates each node's pivot Group (plus optional Mesh offset by -pivotOffset).
  // Pass 2 wires validated parentId links (orphans, cycles, self-parents, and depth > 16 attach to root scene).
  const parentPlan = resolveWebgl3dParentLinks(config.meshes, WEBGL3D_MAX_RIG_DEPTH);
  const pivotGroups: ThreeNS.Group[] = [];
  const meshIdToPivotGroup = state.meshIdToPivotGroup;
  meshIdToPivotGroup.clear();
  const pendingGazeTargets: Array<{ nodeIdx: number; targetId: string }> = [];
  let waterCount = 0;
  let springCount = 0;
  let clothCount = 0;
  let outlineCount = 0;
  let trailCount = 0;
  const needFogClampPatch =
    config.fogEnabled &&
    (config.fogNear > 0.001 || config.fogMax < 0.999 || config.fogHeightFalloff > 0.001);
  const fogPatchOpts =
    config.fogHeightFalloff > 0.001
      ? { heightFalloff: config.fogHeightFalloff, baseY: config.fogBaseY }
      : undefined;
  const exprRoleByMeshId = new Map<string, Webgl3dExpressionRole>();
  if (config.expressionTrack.enabled) {
    for (const roleKey of WEBGL3D_EXPRESSION_ROLES) {
      const targetId = config.expressionTrack.targets[roleKey];
      if (targetId) exprRoleByMeshId.set(targetId, roleKey);
    }
  }

  // Pre-pass: Static `mergeGroup` + opt-in `mergeStatic: true` batching
  // Bucketed by group/material/shadows/renderOrder/fog and chunked at <= 24 meshes AND <= 48k vertices (Uint16-safe).
  const allowAutoMerge = config.mergeStatic === true;
  const excludedIdSet = new Set(config.dynamicExcludedMeshIds);
  const postMergeDrawCap = resolveWebgl3dPostMergeDrawCap({
    qualityMode: config.quality.enabled ? config.quality.mode : null,
    isDraft: isDraftMode,
    isSoftwareGl: state.isSoftwareGl,
  });
  let activeDrawCalls = 0;
  let mergedBatchCount = 0;
  const mergeGeometriesFn =
    state.mergeGeometriesOverride !== undefined
      ? state.mergeGeometriesOverride
      : cachedMergeGeometriesFn;
  const supportsMutableFog = (m: ThreeNS.Material): m is ThreeNS.MeshStandardMaterial | ThreeNS.MeshToonMaterial =>
    m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshToonMaterial;

  const mergedSourceIndices = new Set<number>();
  if (mergeGeometriesFn) {
    const mergeBuckets = new Map<string, number[]>();
    for (let i = 0; i < config.meshes.length; i++) {
      const ms = config.meshes[i];
      if (
        !isMeshEligibleForStaticMerge(ms as unknown as Record<string, unknown>, {
          allowAutoMerge,
          excludedIds: excludedIdSet,
        })
      ) {
        continue;
      }
      const matId = ms.materialId!.trim();
      if (!materialMap.has(matId)) continue;
      const key = buildStaticMergeBucketKey(ms as unknown as Record<string, unknown>);
      let list = mergeBuckets.get(key);
      if (!list) {
        list = [];
        mergeBuckets.set(key, list);
      }
      list.push(i);
    }
    const scratchPos = new THREE.Vector3();
    const scratchEuler = new THREE.Euler();
    const scratchQuat = new THREE.Quaternion();
    const scratchScale = new THREE.Vector3();
    const scratchMat4 = new THREE.Matrix4();
    const scratchPivotMat = new THREE.Matrix4();
    for (const [key, indices] of mergeBuckets.entries()) {
      if (indices.length < 2) continue;
      const firstMs = config.meshes[indices[0]];
      const sharedMat = materialMap.get(firstMs.materialId!.trim());
      if (!sharedMat) continue;

      // Build geometries first so chunking enforces <= 24 meshes AND <= 48,000 vertices per batch
      const builtItems: Array<{ idx: number; geom: ThreeNS.BufferGeometry; vertCount: number }> = [];
      try {
        for (const idx of indices) {
          const ms = config.meshes[idx];
          const g = buildGeometry(THREE, ms, undefined, undefined, config.quality);
          const posAttr = g.getAttribute('position');
          const vertCount = posAttr ? posAttr.count : 0;
          builtItems.push({ idx, geom: g, vertCount });
        }
      } catch (geomErr) {
        for (const item of builtItems) {
          try {
            item.geom.dispose();
          } catch {
            // ignore disposal errors on fallback
          }
        }
        recordWebgl3dRuntimeError({ scope: 'mesh', shotId, itemId: `mergeGroup:${key}`, error: geomErr });
        continue;
      }

      const chunks: Array<Array<{ idx: number; geom: ThreeNS.BufferGeometry; vertCount: number }>> = [];
      let curChunk: Array<{ idx: number; geom: ThreeNS.BufferGeometry; vertCount: number }> = [];
      let curVerts = 0;
      for (const item of builtItems) {
        if (
          curChunk.length > 0 &&
          (curChunk.length >= WEBGL3D_MAX_MERGE_GROUP_SIZE ||
            curVerts + item.vertCount > WEBGL3D_MAX_MERGE_BATCH_VERTICES)
        ) {
          chunks.push(curChunk);
          curChunk = [];
          curVerts = 0;
        }
        curChunk.push(item);
        curVerts += item.vertCount;
      }
      if (curChunk.length > 0) chunks.push(curChunk);

      for (let ci = 0; ci < chunks.length; ci++) {
        const chunk = chunks[ci];
        if (chunk.length < 2) {
          // Singleton falls through to normal mesh loop cleanly
          for (const item of chunk) {
            try {
              item.geom.dispose();
            } catch {
              // ignore
            }
          }
          continue;
        }
        if (activeDrawCalls >= postMergeDrawCap) {
          for (const item of chunk) {
            try {
              item.geom.dispose();
            } catch {
              // ignore
            }
            mergedSourceIndices.add(item.idx);
          }
          continue;
        }

        let anyIndexed = false;
        let anyNonIndexed = false;
        for (const item of chunk) {
          if (item.geom.index) anyIndexed = true;
          else anyNonIndexed = true;
        }
        const forceNonIndexed = anyIndexed && anyNonIndexed;
        const prepared: ThreeNS.BufferGeometry[] = [];
        try {
          for (const item of chunk) {
            const ms = config.meshes[item.idx];
            const pos = toVec3Tuple(ms.position, [0, 0, 0]);
            if (ms.snapToTerrain === true && terrainSampler && ms.geometry !== 'terrain') {
              const snapYOff = isFiniteNum(ms.yOffset) ? clamp(ms.yOffset, -50, 50) : 0;
              pos[1] = sampleMountedTerrainHeight(terrainSampler, pos[0], pos[2]) + snapYOff;
            }
            const pivotOffset = toVec3Tuple(ms.pivotOffset, [0, 0, 0]);
            const rotDeg = toVec3Tuple(ms.rotationDeg, [0, 0, 0]);
            const scaleTuple = normalizeScaleTuple(ms.scale, [1, 1, 1]);
            scratchPos.set(pos[0] + pivotOffset[0], pos[1] + pivotOffset[1], pos[2] + pivotOffset[2]);
            scratchEuler.set((rotDeg[0] * Math.PI) / 180, (rotDeg[1] * Math.PI) / 180, (rotDeg[2] * Math.PI) / 180);
            scratchQuat.setFromEuler(scratchEuler);
            scratchScale.set(scaleTuple[0], scaleTuple[1], scaleTuple[2]);
            scratchMat4.compose(scratchPos, scratchQuat, scratchScale);
            if (pivotOffset[0] !== 0 || pivotOffset[1] !== 0 || pivotOffset[2] !== 0) {
              scratchPivotMat.makeTranslation(-pivotOffset[0], -pivotOffset[1], -pivotOffset[2]);
              scratchMat4.multiply(scratchPivotMat);
            }
            const normG = normalizeGeometryAttributesForMerge(THREE, item.geom, forceNonIndexed);
            if (normG !== item.geom) item.geom.dispose();
            normG.applyMatrix4(scratchMat4);
            prepared.push(normG);
          }
          const merged = mergeGeometriesFn(prepared, false);
          for (const pg of prepared) pg.dispose();
          if (!merged) {
            throw new Error(`mergeGeometries returned null for "${key}#${ci}"`);
          }
          state.disposables.push(merged);
          let batchMat: ThreeNS.Material = sharedMat;
          const needBatchFogClone =
            (firstMs.fog === true && supportsMutableFog(sharedMat) && !sharedMat.fog) ||
            (needFogClampPatch && supportsMutableFog(sharedMat) && (firstMs.fog === true || sharedMat.fog));
          const needBatchClipClone = sceneClipPlanes.length > 0;
          if (needBatchFogClone || needBatchClipClone) {
            batchMat = sharedMat.clone();
            state.disposables.push(batchMat);
            if (supportsMutableFog(batchMat)) {
              if (firstMs.fog === true) {
                batchMat.fog = true;
              }
              if (needFogClampPatch && batchMat.fog) {
                attachFogClampingToMaterial(batchMat, config.fogNear, config.fogMax, fogPatchOpts);
              }
            }
            if (needBatchClipClone) {
              batchMat.clippingPlanes = sceneClipPlanes;
              if (sceneWantsClipDoubleSide) batchMat.side = THREE.DoubleSide;
            }
          }
          const mergedMesh = new THREE.Mesh(merged, batchMat);
          mergedMesh.castShadow = allowShadowsThisScene && firstMs.castShadow !== false;
          mergedMesh.receiveShadow = allowShadowsThisScene && firstMs.receiveShadow !== false;
          if (isFiniteNum(firstMs.renderOrder)) {
            mergedMesh.renderOrder = Math.round(clamp(firstMs.renderOrder, -100, 100));
          }
          scene.add(mergedMesh);
          mergedBatchCount += 1;
          activeDrawCalls += 1;
          for (const item of chunk) mergedSourceIndices.add(item.idx);
        } catch (mergeErr) {
          for (const pg of prepared) {
            try {
              pg.dispose();
            } catch {
              // ignore disposal errors on fallback
            }
          }
          for (const item of chunk) {
            try {
              item.geom.dispose();
            } catch {
              // ignore
            }
          }
          recordWebgl3dRuntimeError({ scope: 'mesh', shotId, itemId: `mergeGroup:${key}`, error: mergeErr });
          console.error(`[OmniFlow webgl_3d] mergeGroup "${key}" failed; falling back to individual meshes:`, mergeErr);
        }
      }
    }
  }

  let sharedInstanceShadowTex: ThreeNS.Texture | null = null;
  let instancedCount = 0;

  for (let i = 0; i < config.meshes.length; i++) {
    const ms = config.meshes[i];
    const pivotGroup = new THREE.Group();
    if (typeof ms.id === 'string' && ms.id.trim()) {
      meshIdToPivotGroup.set(ms.id.trim(), pivotGroup);
    }
    const pos = toVec3Tuple(ms.position, [0, 0, 0]);
    if (
      ms.snapToTerrain === true &&
      terrainSampler &&
      ms.geometry !== 'terrain' &&
      parentPlan.parentIndices[i] === -1 &&
      (ms.instances === undefined || ms.instances === null)
    ) {
      const snapYOff = isFiniteNum(ms.yOffset) ? clamp(ms.yOffset, -50, 50) : 0;
      pos[1] = sampleMountedTerrainHeight(terrainSampler, pos[0], pos[2]) + snapYOff;
    }
    const pivotOffset = toVec3Tuple(ms.pivotOffset, [0, 0, 0]);
    const rotDeg = toVec3Tuple(ms.rotationDeg, [0, 0, 0]);
    const scaleTuple = normalizeScaleTuple(ms.scale, [1, 1, 1]);
    const baseRot: [number, number, number] = [
      (rotDeg[0] * Math.PI) / 180,
      (rotDeg[1] * Math.PI) / 180,
      (rotDeg[2] * Math.PI) / 180,
    ];

    pivotGroup.position.set(
      pos[0] + pivotOffset[0],
      pos[1] + pivotOffset[1],
      pos[2] + pivotOffset[2],
    );
    pivotGroup.rotation.set(baseRot[0], baseRot[1], baseRot[2]);
    pivotGroup.scale.set(scaleTuple[0], scaleTuple[1], scaleTuple[2]);
    const baseVisible = ms.visible !== false;
    pivotGroup.visible = baseVisible;
    pivotGroups.push(pivotGroup);

    const kfs = normalizeWebgl3dKeyframes(ms.keyframes);
    const motionTracks = normalizeWebgl3dProceduralMotion(ms.proceduralMotion);
    const rawSpring = normalizeWebgl3dSpringFollow(ms.springFollow);
    const springSpec =
      rawSpring.enabled && springCount < WEBGL3D_MAX_SPRING_NODES
        ? (springCount++, rawSpring)
        : { ...rawSpring, enabled: false };
    const rawWater = normalizeWebgl3dWaterShader(ms.waterShader);
    const useWater = rawWater.enabled && waterCount < tierCaps.maxWaterShaders;
    if (useWater) waterCount++;
    const rawCloth = normalizeWebgl3dClothWave(ms.clothWave);
    const useCloth = !useWater && rawCloth.enabled && clothCount < tierCaps.maxClothShaders;
    if (useCloth) clothCount++;
    const audioTracks = normalizeWebgl3dAudioReactive(ms.audioReactive);
    const audioDriveTracks = normalizeWebgl3dAudioDrive(ms.audioDrive);
    const physicsMotionSpec = normalizeWebgl3dPhysicsMotion(ms.physicsMotion);
    const hasAudioEmissive =
      audioTracks.some((tr) => tr.target === 'emissiveIntensity') ||
      audioDriveTracks.some((tr) => tr.target === 'emissiveIntensity' || tr.target === 'opacity');
    const blinkSpec = normalizeWebgl3dBlink(ms.blink);
    const gazeSpec = normalizeWebgl3dGaze(ms.gazeTarget, ms.maxYawDeg, ms.maxPitchDeg);
    const rawHullOutline = ms.outlineStyle !== undefined
      ? ms.outlineStyle
      : !Array.isArray(ms.outline)
        ? ms.outline
        : undefined;
    const outlineSpec = normalizeWebgl3dOutline(rawHullOutline);

    const hasColorKeyframes = kfs.some((k) => k.color !== undefined);
    const hasOpacityKeyframes = kfs.some((k) => k.opacity !== undefined);
    const hasOpacityBelowOne = kfs.some((k) => k.opacity !== undefined && k.opacity < 0.999);
    const meshIdTrimmed = typeof ms.id === 'string' ? ms.id.trim() : '';
    const localExprTrack = normalizeWebgl3dExpressionTrack(ms.expressionTrack);
    const explicitRole =
      typeof ms.expressionRole === 'string' && isValidWebgl3dExpressionRole(ms.expressionRole)
        ? (ms.expressionRole.trim() as Webgl3dExpressionRole)
        : null;
    const mappedSceneRole =
      meshIdTrimmed && exprRoleByMeshId.has(meshIdTrimmed)
        ? exprRoleByMeshId.get(meshIdTrimmed)!
        : meshIdTrimmed && isValidWebgl3dExpressionRole(meshIdTrimmed)
          ? (meshIdTrimmed as Webgl3dExpressionRole)
          : null;
    const activeExprTrack = localExprTrack.enabled
      ? localExprTrack
      : config.expressionTrack.enabled && (explicitRole || mappedSceneRole)
        ? config.expressionTrack
        : null;
    const activeExprRole: Webgl3dExpressionRole | null = localExprTrack.enabled
      ? localExprTrack.role ?? explicitRole ?? mappedSceneRole ?? 'head'
      : explicitRole ?? mappedSceneRole;
    const hasExprMatBind = Boolean(activeExprTrack && activeExprRole);
    let colorMaterial: (ThreeNS.MeshStandardMaterial | ThreeNS.MeshPhysicalMaterial | ThreeNS.MeshToonMaterial) | null = null;

    const canEmitDrawCall = !baseVisible || activeDrawCalls < postMergeDrawCap;
    if (ms.kind !== 'group' && !mergedSourceIndices.has(i) && canEmitDrawCall) {
      try {
        const geom = buildGeometry(
          THREE,
          ms,
          useWater ? rawWater.segments : undefined,
          useCloth ? rawCloth.segments : undefined,
          config.quality,
        );
        state.disposables.push(geom);
        let mat: ThreeNS.Material;
        let isTransparentOrTranslucent = hasOpacityBelowOne;
        let clothTimeUniformRef: { value: number } | null = null;
        if (useWater) {
          mat = buildWaterShaderMaterial(
            THREE,
            rawWater,
            config.fogEnabled && ms.fog !== false,
            config.fogColor,
            config.fogDensity,
            config.fogNear,
            config.fogMax,
            primarySunDir,
            state.waterTimeUniforms,
            state.disposables,
            ms.geometry === 'ribbonPath',
          );
        } else {
          const sharedMat = ms.materialId ? materialMap.get(ms.materialId) : undefined;
          const meshRimSpec = normalizeWebgl3dEmissiveRim(
            ms.rimLight !== undefined ? ms.rimLight : ms.emissiveRim,
          );
          const meshSurfaceNoiseSpec = normalizeWebgl3dSurfaceNoise(ms.surfaceNoise);
          const terrainMicroNoiseSpec =
            ms.geometry === 'terrain'
              ? normalizeWebgl3dTerrainMicroNoise(
                  ms.microNoise !== undefined ? ms.microNoise : ms.terrain?.microNoise,
                )
              : null;
          const hasMeshFogOverride = typeof ms.fog === 'boolean';
          const supportsMutableProps = (m: ThreeNS.Material): m is ThreeNS.MeshStandardMaterial | ThreeNS.MeshToonMaterial =>
            m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshToonMaterial;
          const meshClipSpecs =
            ms.clipExempt === true || ms.clipPlane === false
              ? []
              : normalizeWebgl3dClipPlanes(
                  ms.clipPlane,
                  ms.clipPlanes,
                  WEBGL3D_MAX_SHOT_CLIP_PLANES,
                );
          const isClipExempt = ms.clipExempt === true || ms.clipPlane === false;
          const needClipClone =
            meshClipSpecs.length > 0 || (sceneClipPlanes.length > 0 && isClipExempt);
          if (sharedMat) {
            const needFogClone =
              hasMeshFogOverride &&
              supportsMutableProps(sharedMat) &&
              sharedMat.fog !== ms.fog;
            if (
              hasColorKeyframes ||
              hasOpacityKeyframes ||
              needFogClone ||
              useCloth ||
              hasAudioEmissive ||
              hasExprMatBind ||
              needFogClampPatch ||
              meshRimSpec.enabled ||
              meshSurfaceNoiseSpec.enabled ||
              Boolean(terrainMicroNoiseSpec?.enabled) ||
              needClipClone ||
              (sceneClipPlanes.length > 0 && !isClipExempt)
            ) {
              mat = sharedMat.clone();
              state.disposables.push(mat);
            } else {
              mat = sharedMat;
            }
            if (needFogClone && supportsMutableProps(mat)) {
              mat.fog = ms.fog!;
              mat.needsUpdate = true;
            }
          } else {
            const inlineSpec = hasMeshFogOverride ? { ...(ms.material || {}), fog: ms.fog } : ms.material;
            mat = buildMaterial(THREE, inlineSpec, state.disposables, {
              isSoftwareGl: disableTransmission,
              isDraft: isDraftMode,
              maxAnisotropy: maxAniso,
              canvasMapCounter,
              logicalCanvasMapCounter,
              emissiveRimCounter,
              atlasRegistry,
              transparentCanvas: config.transparent,
              maxCanvasMapsGpu: tierCaps.maxCanvasMapsGpu,
              maxLogicalCanvasMaps: tierCaps.maxLogicalCanvasMaps,
              maxCanvasTexSize: tierCaps.maxCanvasTexSize,
              atlasCanvasSize: tierCaps.atlasCanvasSize,
              animatedCanvasMaps: state.animatedCanvasMaps,
              animatedCanvasMapCounter,
              maxAnimatedCanvasMaps,
              onAnimatedCanvasCapWarning,
              vfxTimeUniforms: state.vfxTimeUniforms,
              qualityMode: config.quality.enabled ? config.quality.mode : null,
              assetLibraryMedia,
              textureMapCounter,
            });
          }

          if (renderer.localClippingEnabled) {
            if (isClipExempt) {
              mat.clippingPlanes = [];
            } else if (meshClipSpecs.length > 0) {
              const combined: ThreeNS.Plane[] = sceneClipPlanes.slice();
              let wantsDoubleSide = sceneWantsClipDoubleSide;
              for (let mci = 0; mci < meshClipSpecs.length && combined.length < WEBGL3D_MAX_SHOT_CLIP_PLANES; mci++) {
                const p = registerClipPlane(meshClipSpecs[mci]);
                if (p) {
                  combined.push(p);
                  if (meshClipSpecs[mci].doubleSide) wantsDoubleSide = true;
                }
              }
              mat.clippingPlanes = combined;
              if (wantsDoubleSide) mat.side = THREE.DoubleSide;
            } else if (sceneClipPlanes.length > 0) {
              mat.clippingPlanes = sceneClipPlanes;
              if (sceneWantsClipDoubleSide) mat.side = THREE.DoubleSide;
            }
          }

          if (supportsMutableProps(mat)) {
            const hasGeomVertexColors =
              ms.geometry === 'terrain' && Boolean(geom.getAttribute('color'));
            const wantsTerrainFlatShading =
              ms.geometry === 'terrain' &&
              (ms.flatShading === true || ms.terrain?.flatShading === true);
            if (hasGeomVertexColors || wantsTerrainFlatShading) {
              if (sharedMat && mat === sharedMat) {
                mat = sharedMat.clone();
                state.disposables.push(mat);
              }
              if (supportsMutableProps(mat)) {
                if (hasGeomVertexColors) {
                  mat.vertexColors = true;
                  const explicitColor =
                    (ms.material && ms.material.color !== undefined) ||
                    (ms.materialId && materialSpecMap.get(ms.materialId)?.color !== undefined);
                  if (!explicitColor) {
                    mat.color.set('#FFFFFF');
                  }
                }
                if (wantsTerrainFlatShading && 'flatShading' in mat) {
                  (mat as ThreeNS.MeshStandardMaterial).flatShading = true;
                }
                mat.needsUpdate = true;
              }
            }
            if (supportsMutableProps(mat)) {
              if (hasOpacityBelowOne && !mat.transparent) {
                mat.transparent = true;
                mat.needsUpdate = true;
              }
              if (useCloth) {
                clothTimeUniformRef = attachClothWaveToMaterial(THREE, mat, rawCloth, state.clothTimeUniforms);
              }
              if (meshSurfaceNoiseSpec.enabled) {
                mat = attachSurfaceNoiseToMaterial(THREE, mat, meshSurfaceNoiseSpec, {
                  isSharedMaterial: Boolean(sharedMat && mat === sharedMat),
                  disposables: state.disposables,
                });
              }
              if (terrainMicroNoiseSpec?.enabled) {
                mat = attachSurfaceNoiseToMaterial(
                  THREE,
                  mat,
                  terrainMicroNoiseToSurfaceNoise(terrainMicroNoiseSpec),
                  {
                    isSharedMaterial: Boolean(sharedMat && mat === sharedMat),
                    disposables: state.disposables,
                  },
                );
              }
              if (supportsMutableProps(mat)) {
                if (needFogClampPatch && mat.fog) {
                  attachFogClampingToMaterial(mat, config.fogNear, config.fogMax, fogPatchOpts);
                }
                if (meshRimSpec.enabled && emissiveRimCounter.count < WEBGL3D_MAX_EMISSIVE_RIMS) {
                  attachEmissiveRimToMaterial(THREE, mat, meshRimSpec);
                  emissiveRimCounter.count += 1;
                }
                if (hasColorKeyframes || hasOpacityKeyframes || hasAudioEmissive || hasExprMatBind) {
                  colorMaterial = mat;
                }
                isTransparentOrTranslucent =
                  isTransparentOrTranslucent ||
                  Boolean(mat.transparent) ||
                  (mat instanceof THREE.MeshPhysicalMaterial && mat.transmission > 0.01);
              }
            }
          }
        }

        const wantInstanced =
          ms.instances !== undefined &&
          ms.instances !== null &&
          instancedCount < tierCaps.maxInstancedMeshes;
        const normalizedInstances = wantInstanced
          ? normalizeWebgl3dInstances(ms.instances, {
              isDraft: isDraftMode,
              qualityMode: config.quality.enabled ? config.quality.mode : null,
              isSoftwareGl: state.isSoftwareGl,
            })
          : [];
        const isInstancedBuilt = normalizedInstances.length > 0;
        let mesh: ThreeNS.Mesh;
        let shadowInstMeshToAttach: ThreeNS.InstancedMesh | null = null;
        if (isInstancedBuilt) {
          const instContainerObj =
            ms.instances && !Array.isArray(ms.instances)
              ? (ms.instances as {
                  snapToTerrain?: boolean;
                  yOffset?: number;
                  contactShadow?: boolean | Webgl3dInstanceContactShadowSpec;
                  motion?: unknown;
                })
              : null;
          const snapInstances =
            Boolean(terrainSampler) &&
            (typeof instContainerObj?.snapToTerrain === 'boolean'
              ? instContainerObj.snapToTerrain
              : ms.snapToTerrain === true);
          const defaultInstYOff = isFiniteNum(instContainerObj?.yOffset)
            ? clamp(instContainerObj!.yOffset!, -50, 50)
            : snapInstances && isFiniteNum(ms.yOffset)
              ? clamp(ms.yOffset, -50, 50)
              : 0;
          const safeScaleY = Math.abs(scaleTuple[1]) > 1e-4 ? scaleTuple[1] : 1;

          const instMesh = new THREE.InstancedMesh(geom, mat, normalizedInstances.length);
          const scratchPos = new THREE.Vector3();
          const scratchEuler = new THREE.Euler();
          const scratchQuat = new THREE.Quaternion();
          const scratchScale = new THREE.Vector3();
          const scratchMat4 = new THREE.Matrix4();
          const scratchColor = new THREE.Color();
          let anyColor = false;
          const groundLocalYs = new Float32Array(normalizedInstances.length);

          for (let ii = 0; ii < normalizedInstances.length; ii++) {
            const inst = normalizedInstances[ii];
            let localY = inst.p[1];
            let groundLocalY = inst.p[1];
            if (snapInstances && terrainSampler) {
              const worldX = pos[0] + inst.p[0] * scaleTuple[0];
              const worldZ = pos[2] + inst.p[2] * scaleTuple[2];
              const instYOff = isFiniteNum(inst.yOffset) ? inst.yOffset : defaultInstYOff;
              const rawGroundY = sampleMountedTerrainHeight(terrainSampler, worldX, worldZ);
              groundLocalY = (rawGroundY - (pos[1] + pivotOffset[1])) / safeScaleY + pivotOffset[1];
              localY = groundLocalY + instYOff / safeScaleY;
              inst.p[1] = localY;
            } else if (isFiniteNum(inst.yOffset) || isFiniteNum(instContainerObj?.yOffset)) {
              const yOff = isFiniteNum(inst.yOffset) ? inst.yOffset : clamp(instContainerObj!.yOffset!, -50, 50);
              localY += yOff / safeScaleY;
              inst.p[1] = localY;
            }
            groundLocalYs[ii] = groundLocalY;
            scratchPos.set(inst.p[0], localY, inst.p[2]);
            scratchEuler.set(
              (inst.r[0] * Math.PI) / 180,
              (inst.r[1] * Math.PI) / 180,
              (inst.r[2] * Math.PI) / 180,
            );
            scratchQuat.setFromEuler(scratchEuler);
            scratchScale.set(inst.s[0], inst.s[1], inst.s[2]);
            scratchMat4.compose(scratchPos, scratchQuat, scratchScale);
            instMesh.setMatrixAt(ii, scratchMat4);
            if (inst.color) {
              scratchColor.set(inst.color);
              instMesh.setColorAt(ii, scratchColor);
              anyColor = true;
            }
          }
          instMesh.instanceMatrix.needsUpdate = true;
          if (anyColor && instMesh.instanceColor) {
            instMesh.instanceColor.needsUpdate = true;
          }

          let shadowInstMesh: ThreeNS.InstancedMesh | null = null;
          const instShadowSpec = normalizeWebgl3dInstanceContactShadow(instContainerObj?.contactShadow);
          if (instShadowSpec.enabled) {
            if (!sharedInstanceShadowTex) {
              sharedInstanceShadowTex = buildSharedInstanceShadowTexture(THREE, state.disposables);
            }
            const shadowGeom = new THREE.PlaneGeometry(
              2 * instShadowSpec.radius,
              2 * instShadowSpec.radius,
            );
            shadowGeom.rotateX(-Math.PI * 0.5);
            const shadowMat = new THREE.MeshBasicMaterial({
              map: sharedInstanceShadowTex,
              color: new THREE.Color(instShadowSpec.color),
              transparent: true,
              opacity: instShadowSpec.opacity,
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: -1,
              polygonOffsetUnits: -1,
            });
            state.disposables.push(shadowGeom, shadowMat);
            shadowInstMesh = new THREE.InstancedMesh(shadowGeom, shadowMat, normalizedInstances.length);
            shadowInstMesh.castShadow = false;
            shadowInstMesh.receiveShadow = false;
            shadowInstMesh.renderOrder = 1;
            const idQuat = new THREE.Quaternion();
            for (let ii = 0; ii < normalizedInstances.length; ii++) {
              const inst = normalizedInstances[ii];
              scratchPos.set(inst.p[0], groundLocalYs[ii] + 0.025 / safeScaleY, inst.p[2]);
              scratchScale.set(inst.s[0], 1, inst.s[2]);
              scratchMat4.compose(scratchPos, idQuat, scratchScale);
              shadowInstMesh.setMatrixAt(ii, scratchMat4);
            }
            shadowInstMesh.instanceMatrix.needsUpdate = true;
            if (pivotOffset[0] !== 0 || pivotOffset[1] !== 0 || pivotOffset[2] !== 0) {
              shadowInstMesh.position.set(-pivotOffset[0], -pivotOffset[1], -pivotOffset[2]);
            }
            shadowInstMeshToAttach = shadowInstMesh;
          }

          const instMotionSpec = normalizeWebgl3dInstanceMotion(
            instContainerObj ? instContainerObj.motion : undefined,
            ms.instanceMotion,
          );
          if (
            instMotionSpec.enabled &&
            state.animatedInstancedMeshes.length < tierCaps.maxAnimatedInstancedMeshes
          ) {
            const snapMotion =
              Boolean(terrainSampler) &&
              (typeof instMotionSpec.snapToTerrain === 'boolean'
                ? instMotionSpec.snapToTerrain
                : snapInstances);
            const motionYOff = isFiniteNum(instMotionSpec.yOffset)
              ? instMotionSpec.yOffset
              : defaultInstYOff;
            state.animatedInstancedMeshes.push(
              buildAnimatedInstancedMeshEntry(THREE, instMesh, normalizedInstances, instMotionSpec, {
                shadowInstMesh,
                snapToTerrain: snapMotion,
                defaultYOffset: motionYOff,
                terrainSampler,
                worldPos: [pos[0] + pivotOffset[0], pos[1] + pivotOffset[1], pos[2] + pivotOffset[2]],
                worldScale: scaleTuple,
                meshOffsetY: pivotOffset[1],
              }),
            );
          }
          instancedCount += 1;
          mesh = instMesh;
        } else {
          mesh = new THREE.Mesh(geom, mat);
        }
        if (pivotOffset[0] !== 0 || pivotOffset[1] !== 0 || pivotOffset[2] !== 0) {
          mesh.position.set(-pivotOffset[0], -pivotOffset[1], -pivotOffset[2]);
        }
        mesh.castShadow = allowShadowsThisScene && !useWater && ms.castShadow !== false;
        // Thin undulating cloth planes default receiveShadow=false to avoid GPU ShadowMap self-shadowing black blotches unless explicitly opted in.
        mesh.receiveShadow =
          allowShadowsThisScene &&
          (useCloth ? ms.receiveShadow === true : ms.receiveShadow !== false);
        {
          const matSpecForOrder = ms.materialId ? materialSpecMap.get(ms.materialId) : ms.material;
          const isTransmissiveOrGlass =
            (mat instanceof THREE.MeshPhysicalMaterial && mat.transmission > 0.01) ||
            Boolean(
              matSpecForOrder &&
                isFiniteNum(matSpecForOrder.transmission) &&
                matSpecForOrder.transmission > 0.01,
            );
          if (isFiniteNum(ms.renderOrder)) {
            mesh.renderOrder = Math.round(clamp(ms.renderOrder, -100, 100));
          } else if (isTransmissiveOrGlass) {
            mesh.renderOrder = 2;
          } else if (
            mat.transparent &&
            Boolean(matSpecForOrder?.canvasMap)
          ) {
            mesh.renderOrder = 1;
          }
        }
        pivotGroup.add(mesh);
        if (clothTimeUniformRef) {
          state.clothWaveEntries.push({ timeUniform: clothTimeUniformRef, object: mesh });
        }
        if (mesh.castShadow) {
          state.shadowNodes.push({ object: mesh, baseCastShadow: true });
        }
        if (state.animatedCanvasMaps.length > 0 && 'map' in mat && (mat as { map?: unknown }).map) {
          const matMapTex = (mat as { map?: unknown }).map;
          for (let ami = 0; ami < state.animatedCanvasMaps.length; ami++) {
            const acm = state.animatedCanvasMaps[ami];
            if (acm.texture === matMapTex) {
              if (acm.ownerObject === undefined) {
                acm.ownerObject = mesh;
              } else if (acm.ownerObject !== mesh) {
                // Shared across multiple meshes -> never cull based on a single owner
                acm.ownerObject = null;
              }
            }
          }
        }
        if (baseVisible) activeDrawCalls += 1;
        if (shadowInstMeshToAttach && (!baseVisible || activeDrawCalls < postMergeDrawCap)) {
          pivotGroup.add(shadowInstMeshToAttach);
          if (baseVisible) activeDrawCalls += 1;
        }

        // Opt-in additive radial glow sprite fallback (draft / software GL / transparent hybrid sandwich / missing addons)
        if (useBloomSpriteFallback && bloomSpriteCount < WEBGL3D_MAX_BLOOM_GLOW_SPRITES) {
          const matSpecRef = ms.materialId ? materialSpecMap.get(ms.materialId) : ms.material;
          const meshBloomRaw = ms.bloom;
          const matBloomRaw = matSpecRef?.bloom;
          const explicitOptOut =
            meshBloomRaw === false ||
            (meshBloomRaw && typeof meshBloomRaw === 'object' && meshBloomRaw.enabled === false) ||
            (meshBloomRaw === undefined &&
              (matBloomRaw === false ||
                (matBloomRaw && typeof matBloomRaw === 'object' && matBloomRaw.enabled === false)));
          const explicitOptIn =
            meshBloomRaw === true ||
            (meshBloomRaw && typeof meshBloomRaw === 'object' && meshBloomRaw.enabled !== false) ||
            matBloomRaw === true ||
            (matBloomRaw && typeof matBloomRaw === 'object' && matBloomRaw.enabled !== false);
          const matEmissiveVal =
            matSpecRef && isFiniteNum(matSpecRef.emissiveIntensity) ? matSpecRef.emissiveIntensity : 0;
          if (!explicitOptOut && (explicitOptIn || matEmissiveVal >= 0.85)) {
            if (!sharedBloomGlowTex) {
              sharedBloomGlowTex = buildSharedBloomGlowTexture(THREE, state.disposables);
            }
            if (sharedBloomGlowTex) {
              const effBloomObj =
                meshBloomRaw && typeof meshBloomRaw === 'object'
                  ? meshBloomRaw
                  : matBloomRaw && typeof matBloomRaw === 'object'
                    ? matBloomRaw
                    : null;
              const fallbackHex =
                effBloomObj?.color ??
                (matSpecRef?.emissive && HEX_6_RE.test(matSpecRef.emissive.trim())
                  ? matSpecRef.emissive
                  : config.bloom.color);
              const spriteHex = sanitizeHex(fallbackHex, config.bloom.color);
              const spriteOpacity = clamp(
                isFiniteNum(effBloomObj?.opacity) ? effBloomObj!.opacity! : config.bloom.opacity,
                0.05,
                0.95,
              );
              const spriteScaleMul = clamp(
                isFiniteNum(effBloomObj?.scale) ? effBloomObj!.scale! : config.bloom.scale,
                1.1,
                4.5,
              );
              const arrSize = Array.isArray(ms.size) ? ms.size : null;
              const baseExtent = Math.max(
                0.35,
                isFiniteNum(ms.radius)
                  ? ms.radius * 2
                  : isFiniteNum(ms.width)
                    ? Math.max(ms.width, isFiniteNum(ms.height) ? ms.height : ms.width)
                    : arrSize
                      ? Math.max(arrSize[0] || 0, arrSize[1] || 0, arrSize[2] || 0)
                      : isFiniteNum(ms.size)
                        ? ms.size
                        : 1,
              );
              const glowSprite = buildBloomGlowSprite(
                THREE,
                sharedBloomGlowTex,
                spriteHex,
                spriteOpacity,
                baseExtent * spriteScaleMul,
                state.disposables,
              );
              if (pivotOffset[0] !== 0 || pivotOffset[1] !== 0 || pivotOffset[2] !== 0) {
                glowSprite.position.set(-pivotOffset[0], -pivotOffset[1], -pivotOffset[2]);
              }
              pivotGroup.add(glowSprite);
              bloomSpriteCount += 1;
            }
          }
        }

        if (!isInstancedBuilt && outlineSpec.enabled && outlineCount < WEBGL3D_MAX_OUTLINE_MESHES) {
          try {
            const outlineMesh = buildInvertedHullOutlineMesh(
              THREE,
              geom,
              outlineSpec,
              { isTransparentOrTranslucent, isWater: useWater, isCloth: useCloth },
              state.disposables,
            );
            if (outlineMesh) {
              outlineCount += 1;
              if (pivotOffset[0] !== 0 || pivotOffset[1] !== 0 || pivotOffset[2] !== 0) {
                outlineMesh.position.set(-pivotOffset[0], -pivotOffset[1], -pivotOffset[2]);
              }
              pivotGroup.add(outlineMesh);
            }
          } catch (outlineErr) {
            const meshId = String(ms.id ?? i);
            recordWebgl3dRuntimeError({ scope: 'outline', shotId, itemId: meshId, error: outlineErr });
            console.error(
              `[OmniFlow webgl_3d] Outline for "${meshId}" failed; skipping outline:`,
              outlineErr,
            );
          }
        }
      } catch (meshErr) {
        const meshId = String(ms.id ?? i);
        recordWebgl3dRuntimeError({ scope: 'mesh', shotId, itemId: meshId, error: meshErr });
        console.error(
          `[OmniFlow webgl_3d] Mesh "${meshId}" build failed; skipping mesh:`,
          meshErr,
        );
      }
    }

    const hasSpin = Boolean(ms.spinDegPerSec);
    const footLockSpec = normalizeWebgl3dFootLock(ms.footLock);
    const trailSpec = normalizeWebgl3dTrailRibbon(ms.trail);
    let trailHandle: TrailRibbonHandle | null = null;
    if (trailSpec.enabled && trailCount < WEBGL3D_MAX_TRAIL_RIBBONS) {
      try {
        trailHandle = buildTrailRibbonHandle(THREE, trailSpec, state.disposables);
        scene.add(trailHandle.mesh);
        trailCount += 1;
        state.hasAnyTrailNode = true;
      } catch (trailErr) {
        recordWebgl3dRuntimeError({ scope: 'mesh', shotId, itemId: `${meshIdTrimmed || i}.trail`, error: trailErr });
      }
    }

    let animNodeIndex: number | null = null;
    let origKeyframes: NormalizedWebgl3dKeyframe[] = [];
    let origKfBase: Webgl3dMeshKfBase | null = null;
    if (
      hasSpin ||
      kfs.length > 0 ||
      motionTracks.length > 0 ||
      springSpec.enabled ||
      audioTracks.length > 0 ||
      audioDriveTracks.length > 0 ||
      physicsMotionSpec.enabled ||
      blinkSpec.enabled ||
      gazeSpec.enabled ||
      footLockSpec.enabled ||
      Boolean(trailHandle) ||
      Boolean(activeExprTrack && activeExprRole)
    ) {
      const spinDeg = hasSpin ? toVec3Tuple(ms.spinDegPerSec, [0, 0, 0]) : [0, 0, 0];
      if (footLockSpec.enabled) state.hasAnyFootLockNode = true;
      const baseOpacity = colorMaterial ? colorMaterial.opacity : 1;
      const baseColor = colorMaterial ? `#${colorMaterial.color.getHexString().toUpperCase()}` : '#CBD5E1';
      const baseEmissiveIntensity =
        colorMaterial && 'emissiveIntensity' in colorMaterial ? colorMaterial.emissiveIntensity : 0;
      const animIdx = state.animatedMeshes.length;
      if (gazeSpec.enabled) {
        state.hasAnyGazeNode = true;
        if (gazeSpec.targetMode === 'mesh' && gazeSpec.targetMeshId) {
          pendingGazeTargets.push({ nodeIdx: animIdx, targetId: gazeSpec.targetMeshId });
        }
      }
      const kfBaseObj: Webgl3dMeshKfBase = {
        pos: [pos[0], pos[1], pos[2]],
        rotRad: [baseRot[0], baseRot[1], baseRot[2]],
        scale: [scaleTuple[0], scaleTuple[1], scaleTuple[2]],
        opacity: baseOpacity,
        color: baseColor,
      };
      origKeyframes = kfs.slice();
      origKfBase = {
        pos: [pos[0], pos[1], pos[2]],
        rotRad: [baseRot[0], baseRot[1], baseRot[2]],
        scale: [scaleTuple[0], scaleTuple[1], scaleTuple[2]],
        opacity: baseOpacity,
        color: baseColor,
      };
      animNodeIndex = animIdx;
      state.animatedMeshes.push({
        meshIndex: i,
        parentMeshIndex: parentPlan.parentIndices[i],
        pivotGroup,
        pivotOffset,
        basePos: [pos[0], pos[1], pos[2]],
        baseRot: [baseRot[0], baseRot[1], baseRot[2]],
        baseScale: [scaleTuple[0], scaleTuple[1], scaleTuple[2]],
        spinRad: [
          (spinDeg[0] * Math.PI) / 180,
          (spinDeg[1] * Math.PI) / 180,
          (spinDeg[2] * Math.PI) / 180,
        ],
        hasSpin,
        keyframes: kfs,
        kfBase: kfBaseObj,
        kfScratch: {
          posX: pos[0],
          posY: pos[1],
          posZ: pos[2],
          rotX: baseRot[0],
          rotY: baseRot[1],
          rotZ: baseRot[2],
          scaleX: scaleTuple[0],
          scaleY: scaleTuple[1],
          scaleZ: scaleTuple[2],
          opacity: baseOpacity,
          color: baseColor,
        },
        motionTracks,
        motionScratch: {
          posX: 0,
          posY: 0,
          posZ: 0,
          rotX: 0,
          rotY: 0,
          rotZ: 0,
          scaleAddX: 0,
          scaleAddY: 0,
          scaleAddZ: 0,
        },
        springSpec,
        springScratch: { posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0 },
        audioTracks,
        audioScratch: {
          posYAdd: 0,
          rotXAdd: 0,
          scaleXMul: 1,
          scaleYMul: 1,
          scaleZMul: 1,
          emissiveIntensity: null,
        },
        audioDriveTracks,
        audioDriveScratch: createAudioDriveEvalScratch(),
        physicsMotionSpec,
        physicsMotionScratch: createPhysicsMotionScratch(),
        baseEmissiveIntensity,
        blinkSpec,
        gazeSpec,
        gazeTargetGroup: null,
        gazeScratch: { pitchAdd: 0, yawAdd: 0 },
        footLockSpec,
        footLockScratch: { deltaY: 0, locked: false, flattenTilt: false },
        expressionTrack: activeExprTrack,
        expressionRole: activeExprRole,
        expressionMeshId: meshIdTrimmed,
        expressionScratch: {
          scaleXMul: 1,
          scaleYMul: 1,
          scaleZMul: 1,
          posXAdd: 0,
          posYAdd: 0,
          rotXRadAdd: 0,
          rotYRadAdd: 0,
          rotZRadAdd: 0,
          emissiveAdd: 0,
          opacityOverride: null,
        },
        trailHandle,
        evalPos: [pos[0], pos[1], pos[2]],
        evalRot: [baseRot[0], baseRot[1], baseRot[2]],
        colorMaterial,
        hasColorKeyframes,
        hasOpacityKeyframes,
        scratchColor: colorMaterial && hasColorKeyframes ? new THREE.Color() : null,
      });
    }

    const cullDist = normalizeWebgl3dCullDistance(ms.cullDistance);
    let cullNode: CullableWebgl3dNode | null = null;
    if (cullDist !== null) {
      cullNode = {
        object: pivotGroup,
        cullDistSq: cullDist * cullDist,
        hiddenByOverride: !baseVisible,
      };
      state.cullableNodes.push(cullNode);
    }

    if (meshIdTrimmed && !state.baseMeshRecords.has(meshIdTrimmed)) {
      state.baseMeshRecords.set(meshIdTrimmed, {
        meshId: meshIdTrimmed,
        meshIndex: i,
        parentMeshIndex: parentPlan.parentIndices[i],
        pivotGroup,
        pivotOffset: [pivotOffset[0], pivotOffset[1], pivotOffset[2]],
        basePos: [pos[0], pos[1], pos[2]],
        baseRot: [baseRot[0], baseRot[1], baseRot[2]],
        baseScale: [scaleTuple[0], scaleTuple[1], scaleTuple[2]],
        baseVisible,
        cullNode,
        animNodeIndex,
        origKeyframes,
        origKfBase,
        overrideAnimNodeIndex: null,
      });
    }
  }

  state.mergedBatchCount = mergedBatchCount;
  state.activeDrawCallCount = activeDrawCalls;

  for (let gi = 0; gi < pendingGazeTargets.length; gi++) {
    const pg = pendingGazeTargets[gi];
    const targetGrp = meshIdToPivotGroup.get(pg.targetId) ?? null;
    if (targetGrp && state.animatedMeshes[pg.nodeIdx]) {
      state.animatedMeshes[pg.nodeIdx].gazeTargetGroup = targetGrp;
    }
  }

  for (let i = 0; i < pivotGroups.length; i++) {
    const pIdx = parentPlan.parentIndices[i];
    if (pIdx >= 0 && pIdx < pivotGroups.length && pIdx !== i) {
      pivotGroups[pIdx].add(pivotGroups[i]);
    } else {
      scene.add(pivotGroups[i]);
    }
  }

  // Batch 8: Strictly opt-in lazy Vault `.GLB` loader (zero Vault reads when Use Vault Assets is OFF)
  if (isCustomAssetVaultEnabled()) {
    const mountSceneRef = scene;
    for (let i = 0; i < config.meshes.length; i++) {
      const ms = config.meshes[i];
      if (!ms.vaultAssetId || !ms.vaultAssetId.trim()) continue;
      const targetPivot = pivotGroups[i];
      if (!targetPivot) continue;
      const vaultId = ms.vaultAssetId.trim();
      const item = findEnabledVaultItemById(vaultId);
      if (!item) {
        recordWebgl3dRuntimeError({
          scope: 'mesh',
          shotId,
          itemId: ms.id || vaultId,
          error: `Vault asset "${vaultId}" not found; gracefully skipping.`,
        });
        continue;
      }
      if (ms.instances !== undefined && ms.instances !== null && item.scan3d) {
        const guard = checkGlbInstancingTriangleGuard(item.scan3d.triangleCount);
        if (!guard.allowed) {
          recordWebgl3dRuntimeError({
            scope: 'mesh',
            shotId,
            itemId: ms.id || vaultId,
            error: guard.reason || 'GLB instancing triangle guard exceeded.',
          });
          continue;
        }
      }
      if (item.scan3d?.sourceKind !== 'glb' && !item.sourceFile?.toLowerCase().endsWith('.glb')) {
        continue;
      }
      const meshSpecSnapshot = ms;
      void (async () => {
        try {
          const buf = await getVaultItemArrayBuffer(item.compositeKey);
          if (!buf || state.scene !== mountSceneRef || !isCustomAssetVaultEnabled()) return;
          const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
          if (state.scene !== mountSceneRef) return;
          const loader = new GLTFLoader();
          const gltf = await loader.parseAsync(buf, '');
          if (state.scene !== mountSceneRef) return;
          const rootObj = gltf.scene;
          // Auto-ground normalization: minY = 0
          const box = new THREE.Box3().setFromObject(rootObj);
          if (Number.isFinite(box.min.y)) {
            rootObj.position.y -= box.min.y;
          }
          const nodeMap = new Map<string, GlbRuntimeObjectLike>();
          const boneMap = new Map<string, GlbRuntimeObjectLike>();
          const morphMeshes: Array<{ dict: Record<string, number>; influences: number[] }> = [];
          rootObj.traverse((child) => {
            const obj = child as unknown as GlbRuntimeObjectLike & { isBone?: boolean; isMesh?: boolean; geometry?: { dispose?: () => void }; material?: unknown };
            if (obj.name) {
              nodeMap.set(obj.name, obj);
              if (obj.isBone) boneMap.set(obj.name, obj);
            }
            if (obj.morphTargetDictionary && Array.isArray(obj.morphTargetInfluences)) {
              morphMeshes.push({
                dict: obj.morphTargetDictionary,
                influences: obj.morphTargetInfluences,
              });
            }
            if (obj.isMesh && obj.geometry?.dispose) {
              state.disposables.push(obj.geometry as { dispose: () => void });
            }
            if (obj.isMesh && obj.material) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const mt of mats) {
                if (mt && typeof (mt as { dispose?: () => void }).dispose === 'function') {
                  state.disposables.push(mt as { dispose: () => void });
                }
              }
            }
          });

          if (meshSpecSnapshot.materialOverrides) {
            applyGlbMaterialOverrides(
              rootObj as unknown as GlbRuntimeObjectLike,
              meshSpecSnapshot.materialOverrides,
            );
          }

          let mixerSetTime: ((localTimeSec: number, weight: number) => void) | undefined;
          let clipDurationSec = 1;
          const animSpec = normalizeGlbAnimationClip(meshSpecSnapshot.animationClip);
          if (animSpec && Array.isArray(gltf.animations) && gltf.animations.length > 0) {
            const clip =
              gltf.animations.find((c) => c.name === animSpec.name) ||
              gltf.animations.find((c) => c.name.toLowerCase() === animSpec.name.toLowerCase()) ||
              gltf.animations[0];
            if (clip) {
              clipDurationSec = Math.max(0.001, clip.duration || 1);
              const mixer = new THREE.AnimationMixer(rootObj);
              const action = mixer.clipAction(clip);
              action.play();
              mixerSetTime = (localTimeSec: number, weight: number) => {
                action.setEffectiveWeight(weight);
                action.time = localTimeSec;
                mixer.update(0);
              };
            }
          }

          const attachSpecs = normalizeGlbAttachToBone(meshSpecSnapshot.attachToBone);
          for (const att of attachSpecs) {
            const boneObj = boneMap.get(att.boneName) || nodeMap.get(att.boneName);
            if (!boneObj || typeof boneObj.add !== 'function') continue;
            if (att.meshId) {
              const existingChild = meshIdToPivotGroup.get(att.meshId);
              if (existingChild) {
                existingChild.position.set(att.offset[0], att.offset[1], att.offset[2]);
                existingChild.rotation.set(
                  (att.rotationDeg[0] * Math.PI) / 180,
                  (att.rotationDeg[1] * Math.PI) / 180,
                  (att.rotationDeg[2] * Math.PI) / 180,
                );
                existingChild.scale.set(att.scale[0], att.scale[1], att.scale[2]);
                boneObj.add(existingChild as unknown as GlbRuntimeObjectLike);
              }
            }
          }

          targetPivot.add(rootObj);
          const rigState: GlbRuntimeRigState = {
            root: rootObj as unknown as GlbRuntimeObjectLike,
            nodeMap,
            boneMap,
            morphMeshes,
            animationSpec: animSpec,
            clipDurationSec,
            mixerSetTime,
            boneOverrides: normalizeGlbBoneOverrides(meshSpecSnapshot.boneOverrides),
            morphOverrides: normalizeGlbMorphOverrides(meshSpecSnapshot.morphOverrides),
            hideNodes: new Set(normalizeGlbHideNodes(meshSpecSnapshot.hideNodes)),
          };
          applyGlbCustomizationsAtTime(rigState, 0, 0, 4.5, null);
          state.glbVaultRigs.push(rigState);
        } catch (glbErr) {
          recordWebgl3dRuntimeError({
            scope: 'mesh',
            shotId,
            itemId: meshSpecSnapshot.id || vaultId,
            error: glbErr,
          });
        }
      })();
    }
  }

  // Optional soft radial contactShadow plane (zero extra shadow-map passes)
  if (config.contactShadow.enabled) {
    try {
      const csMesh = buildContactShadowMesh(THREE, config.contactShadow, state.disposables);
      if (csMesh) {
        scene.add(csMesh);
        state.contactShadowMesh = csMesh;
        state.contactShadowOffsetX = config.contactShadow.x;
        state.contactShadowOffsetZ = config.contactShadow.z;
        if (config.contactShadow.followMeshId) {
          state.contactShadowFollowGroup =
            meshIdToPivotGroup.get(config.contactShadow.followMeshId) ?? null;
        }
      }
    } catch (csErr) {
      recordWebgl3dRuntimeError({ scope: 'mesh', shotId, itemId: 'contactShadow', error: csErr });
      console.error('[OmniFlow webgl_3d] contactShadow build failed; skipping:', csErr);
    }
  }

  // Optional additive volumetric godRays planes (capped at 6 beams/shot)
  if (config.godRays.enabled) {
    try {
      const rig = buildGodRaysRig(THREE, config.godRays, state.disposables);
      if (rig) {
        scene.add(rig.group);
        state.godRaysRig = rig;
      }
    } catch (grErr) {
      recordWebgl3dRuntimeError({ scope: 'mesh', shotId, itemId: 'godRays', error: grErr });
      console.error('[OmniFlow webgl_3d] godRays build failed; skipping:', grErr);
    }
  }

  // Optional single-draw-call THREE.Points 3D particle systems (capped at 4 systems, 160 pts each)
  if (config.particles.length > 0) {
    try {
      const dotTex = buildSharedParticleDotTexture(THREE, state.disposables);
      const puffTex = config.particles.some((ps) => ps.softPuff)
        ? buildSharedParticlePuffTexture(THREE, state.disposables)
        : null;
      for (let pi = 0; pi < config.particles.length; pi++) {
        const ps = config.particles[pi];
        const lodCount = applyWebgl3dLodSegmentScale(ps.count, config.quality, 8);
        const scaledSpec = lodCount === ps.count ? ps : { ...ps, count: lodCount };
        const followGrp = ps.followMeshId ? meshIdToPivotGroup.get(ps.followMeshId) ?? null : null;
        const handle = buildParticleSystemHandle(THREE, scaledSpec, dotTex, followGrp, state.disposables, {
          puffTexture: puffTex,
          transparentCanvas: config.transparent,
        });
        scene.add(handle.points);
        state.particleSystems.push(handle);
      }
    } catch (pErr) {
      recordWebgl3dRuntimeError({ scope: 'mesh', shotId, itemId: 'particles', error: pErr });
      console.error('[OmniFlow webgl_3d] 3D particle build failed; skipping:', pErr);
    }
  }

  // Optional smart cameraPreset targetMeshId link
  if (config.cameraPreset.enabled && config.cameraPreset.targetMeshId) {
    state.cameraTargetGroup = meshIdToPivotGroup.get(config.cameraPreset.targetMeshId) ?? null;
  }

  // Optional Phase 7A spline camera paths (zero allocations when omitted)
  syncCameraPathCurvesOnState(THREE, state, config.cameraPath);

  // Optional single planar reflection plane (half-resolution WebGLRenderTarget)
  if (config.planarReflection.enabled && config.quality.allowPlanarReflection) {
    const rw = Math.max(32, Math.round(backW * 0.5));
    const rh = Math.max(32, Math.round(backH * 0.5));
    const reflTarget = new THREE.WebGLRenderTarget(rw, rh, {
      depthBuffer: true,
      stencilBuffer: false,
    });
    const reflGeo = new THREE.PlaneGeometry(config.planarReflection.width, config.planarReflection.depth);
    const reflMat = new THREE.MeshBasicMaterial({
      map: reflTarget.texture,
      color: config.planarReflection.tintColor,
      transparent: true,
      opacity: config.planarReflection.opacity,
      depthWrite: false,
    });
    const reflPlane = new THREE.Mesh(reflGeo, reflMat);
    reflPlane.rotation.x = -Math.PI * 0.5;
    reflPlane.position.y = config.planarReflection.y;
    scene.add(reflPlane);

    state.disposables.push(reflGeo, reflMat);
    state.reflectionTarget = reflTarget;
    state.reflectionCamera = new THREE.PerspectiveCamera(
      config.cameraFov,
      backW / Math.max(1, backH),
      0.1,
      config.cameraFar,
    );
    state.reflectionPlane = reflPlane;
  }

  // Optional Post-FX composer: Unified HDR pipeline (Batch 2) or legacy 0.5x Selective Bloom
  if (useUnifiedHdrPostPass) {
    const tm = resolveToneMappingParams(config);
    state.bloomComposer = buildUnifiedHdrPostFxComposer(
      THREE,
      renderer,
      scene,
      camera,
      backW,
      backH,
      config.postProcess,
      effectivePostFxAddons,
      {
        supportsHalfFloat: state.supportsHalfFloatPostFx,
        transparentCanvas: config.transparent,
        toneMappingMode: tm.mode,
        exposure: tm.exposure,
      },
    );
  } else if (useBloomPostPass) {
    state.bloomComposer = buildSelectiveBloomComposer(
      THREE,
      renderer,
      scene,
      camera,
      backW,
      backH,
      config.bloom,
      effectivePostFxAddons,
    );
  }

  const overlayGroup = new THREE.Group();
  scene.add(overlayGroup);
  state.shotOverlayGroup = overlayGroup;
  state.scene = scene;
  state.camera = camera;
  // Save immutable Shot 1 environment baseline for scrub-safe sharedWorld environmentOverrides restore
  state.baseBackgroundColor = config.backgroundColor;
  state.baseBackgroundObj = scene.background ?? null;
  state.baseFogState =
    scene.fog instanceof THREE.FogExp2
      ? {
          enabled: true,
          colorHex: `#${scene.fog.color.getHexString().toUpperCase()}`,
          density: scene.fog.density,
        }
      : null;
  state.baseSkyDomeVisible = Boolean(state.skyDomeMesh?.visible);
  state.activeSkyDomeVisible = state.baseSkyDomeVisible;
  if (state.skyDomeMesh && state.skyDomeMesh.material instanceof THREE.ShaderMaterial) {
    const u = state.skyDomeMesh.material.uniforms;
    const sd = u.uSunDir?.value;
    state.baseSkyDomeUniforms = {
      topHex: u.uTopColor?.value?.getHexString ? `#${u.uTopColor.value.getHexString().toUpperCase()}` : config.skyTopColor,
      horizonHex: u.uHorizonColor?.value?.getHexString ? `#${u.uHorizonColor.value.getHexString().toUpperCase()}` : config.skyHorizonColor,
      bottomHex: u.uBottomColor?.value?.getHexString ? `#${u.uBottomColor.value.getHexString().toUpperCase()}` : config.skyBottomColor,
      sunDir: sd ? [sd.x, sd.y, sd.z] : [...config.skyDome.sunDir],
      sunSize: typeof u.uSunSize?.value === 'number' ? u.uSunSize.value : config.skyDome.sunSize,
      sunHalo: typeof u.uSunHalo?.value === 'number' ? u.uSunHalo.value : config.skyDome.sunHalo,
      sunColorHex: u.uSunColor?.value?.getHexString ? `#${u.uSunColor.value.getHexString().toUpperCase()}` : config.skyDome.sunColor,
      starDensity: typeof u.uStarDensity?.value === 'number' ? u.uStarDensity.value : config.skyDome.starDensity,
      cloudsEnabled: typeof u.uCloudsEnabled?.value === 'number' ? u.uCloudsEnabled.value : 0,
      cloudCoverage: typeof u.uCloudCoverage?.value === 'number' ? u.uCloudCoverage.value : config.skyDome.cloudCoverage,
      cloudSpeed: typeof u.uCloudSpeed?.value === 'number' ? u.uCloudSpeed.value : config.skyDome.cloudSpeed,
      cloudScale: typeof u.uCloudScale?.value === 'number' ? u.uCloudScale.value : config.skyDome.cloudScale,
      cloudColorHex: u.uCloudColor?.value?.getHexString ? `#${u.uCloudColor.value.getHexString().toUpperCase()}` : config.skyDome.cloudColor,
      cloudOpacity: typeof u.uCloudOpacity?.value === 'number' ? u.uCloudOpacity.value : config.skyDome.cloudOpacity,
    };
  } else {
    state.baseSkyDomeUniforms = null;
  }
  state.envPostProcessDisabled = false;
  applyShotOverlayToState(state, config, backW, backH, shotId, false, assetLibraryMedia);
}

function applyLightOverridesToState(
  state: SharedWebgl3dState,
  overrides: ReadonlyArray<NormalizedWebgl3dLightOverride>,
): void {
  const { THREE, baseLights } = state;
  for (let i = 0; i < baseLights.length; i++) {
    const entry = baseLights[i];
    entry.light.intensity = entry.baseIntensity;
    entry.light.color.set(entry.baseColorHex);
    if (entry.baseGroundHex && entry.light instanceof THREE.HemisphereLight) {
      entry.light.groundColor.set(entry.baseGroundHex);
    }
    if (entry.basePos && entry.light.position) {
      entry.light.position.set(entry.basePos[0], entry.basePos[1], entry.basePos[2]);
    }
    if (entry.animEntry) {
      entry.animEntry.baseIntensity = entry.baseIntensity;
      entry.animEntry.baseColorHex = entry.baseColorHex;
    }
  }
  for (let i = 0; i < overrides.length; i++) {
    const ov = overrides[i];
    const entry = baseLights[ov.index];
    if (!entry) continue;
    if (ov.intensity !== null) {
      entry.light.intensity = ov.intensity;
      if (entry.animEntry) entry.animEntry.baseIntensity = ov.intensity;
    }
    if (ov.color !== null) {
      entry.light.color.set(ov.color);
      if (entry.animEntry) entry.animEntry.baseColorHex = ov.color;
    }
    if (ov.groundColor !== null && entry.light instanceof THREE.HemisphereLight) {
      entry.light.groundColor.set(ov.groundColor);
    }
    if (ov.position !== null && entry.light.position) {
      entry.light.position.set(ov.position[0], ov.position[1], ov.position[2]);
    }
  }
}

function applyMeshOverridesToState(
  state: SharedWebgl3dState,
  overrides: ReadonlyArray<NormalizedWebgl3dMeshOverrideEntry>,
): void {
  if (state.baseMeshRecords.size === 0) return;

  // Step 1: Always reset all base scene meshes to Shot 1's immutable baseline for 100% scrub determinism
  for (const rec of state.baseMeshRecords.values()) {
    rec.pivotGroup.visible = rec.baseVisible;
    rec.pivotGroup.position.set(
      rec.basePos[0] + rec.pivotOffset[0],
      rec.basePos[1] + rec.pivotOffset[1],
      rec.basePos[2] + rec.pivotOffset[2],
    );
    rec.pivotGroup.rotation.set(rec.baseRot[0], rec.baseRot[1], rec.baseRot[2]);
    rec.pivotGroup.scale.set(rec.baseScale[0], rec.baseScale[1], rec.baseScale[2]);
    if (rec.cullNode) {
      rec.cullNode.hiddenByOverride = !rec.baseVisible;
    }
    if (rec.animNodeIndex !== null) {
      const entry = state.animatedMeshes[rec.animNodeIndex];
      if (entry) {
        entry.basePos[0] = rec.basePos[0];
        entry.basePos[1] = rec.basePos[1];
        entry.basePos[2] = rec.basePos[2];
        entry.baseRot[0] = rec.baseRot[0];
        entry.baseRot[1] = rec.baseRot[1];
        entry.baseRot[2] = rec.baseRot[2];
        entry.baseScale[0] = rec.baseScale[0];
        entry.baseScale[1] = rec.baseScale[1];
        entry.baseScale[2] = rec.baseScale[2];
        entry.keyframes = rec.origKeyframes;
        if (rec.origKfBase) {
          entry.kfBase.pos[0] = rec.origKfBase.pos[0];
          entry.kfBase.pos[1] = rec.origKfBase.pos[1];
          entry.kfBase.pos[2] = rec.origKfBase.pos[2];
          entry.kfBase.rotRad[0] = rec.origKfBase.rotRad[0];
          entry.kfBase.rotRad[1] = rec.origKfBase.rotRad[1];
          entry.kfBase.rotRad[2] = rec.origKfBase.rotRad[2];
          entry.kfBase.scale[0] = rec.origKfBase.scale[0];
          entry.kfBase.scale[1] = rec.origKfBase.scale[1];
          entry.kfBase.scale[2] = rec.origKfBase.scale[2];
          entry.kfBase.opacity = rec.origKfBase.opacity;
          entry.kfBase.color = rec.origKfBase.color;
        }
      }
    }
    if (rec.overrideAnimNodeIndex !== null) {
      const ovEntry = state.animatedMeshes[rec.overrideAnimNodeIndex];
      if (ovEntry) {
        ovEntry.isInactiveOverride = true;
        ovEntry.keyframes = [];
      }
    }
  }

  // Step 2: Apply active shot's meshOverrides on top of baseline
  for (let i = 0; i < overrides.length; i++) {
    const ov = overrides[i];
    const rec = state.baseMeshRecords.get(ov.meshId);
    if (!rec) continue;

    const nextPosX = ov.position ? ov.position[0] : rec.basePos[0];
    const nextPosY = ov.position ? ov.position[1] : rec.basePos[1];
    const nextPosZ = ov.position ? ov.position[2] : rec.basePos[2];
    const nextRotX = ov.rotationRad ? ov.rotationRad[0] : rec.baseRot[0];
    const nextRotY = ov.rotationRad ? ov.rotationRad[1] : rec.baseRot[1];
    const nextRotZ = ov.rotationRad ? ov.rotationRad[2] : rec.baseRot[2];
    const nextScaleX = ov.scale ? ov.scale[0] : rec.baseScale[0];
    const nextScaleY = ov.scale ? ov.scale[1] : rec.baseScale[1];
    const nextScaleZ = ov.scale ? ov.scale[2] : rec.baseScale[2];
    const nextVisible = ov.visible !== null ? ov.visible : rec.baseVisible;

    rec.pivotGroup.visible = nextVisible;
    rec.pivotGroup.position.set(
      nextPosX + rec.pivotOffset[0],
      nextPosY + rec.pivotOffset[1],
      nextPosZ + rec.pivotOffset[2],
    );
    rec.pivotGroup.rotation.set(nextRotX, nextRotY, nextRotZ);
    rec.pivotGroup.scale.set(nextScaleX, nextScaleY, nextScaleZ);
    if (rec.cullNode) {
      rec.cullNode.hiddenByOverride = !nextVisible;
    }

    if (rec.animNodeIndex !== null) {
      const entry = state.animatedMeshes[rec.animNodeIndex];
      if (entry) {
        entry.basePos[0] = nextPosX;
        entry.basePos[1] = nextPosY;
        entry.basePos[2] = nextPosZ;
        entry.baseRot[0] = nextRotX;
        entry.baseRot[1] = nextRotY;
        entry.baseRot[2] = nextRotZ;
        entry.baseScale[0] = nextScaleX;
        entry.baseScale[1] = nextScaleY;
        entry.baseScale[2] = nextScaleZ;
        entry.kfBase.pos[0] = nextPosX;
        entry.kfBase.pos[1] = nextPosY;
        entry.kfBase.pos[2] = nextPosZ;
        entry.kfBase.rotRad[0] = nextRotX;
        entry.kfBase.rotRad[1] = nextRotY;
        entry.kfBase.rotRad[2] = nextRotZ;
        entry.kfBase.scale[0] = nextScaleX;
        entry.kfBase.scale[1] = nextScaleY;
        entry.kfBase.scale[2] = nextScaleZ;
        if (ov.hasKeyframes) {
          entry.keyframes = ov.keyframes;
        }
      }
    } else if (ov.hasKeyframes && ov.keyframes.length > 0) {
      let ovEntry: AnimatedWebgl3dNode | undefined;
      if (rec.overrideAnimNodeIndex !== null) {
        ovEntry = state.animatedMeshes[rec.overrideAnimNodeIndex];
      }
      if (!ovEntry) {
        rec.overrideAnimNodeIndex = state.animatedMeshes.length;
        ovEntry = {
          meshIndex: rec.meshIndex,
          parentMeshIndex: rec.parentMeshIndex,
          pivotGroup: rec.pivotGroup,
          pivotOffset: [rec.pivotOffset[0], rec.pivotOffset[1], rec.pivotOffset[2]],
          basePos: [nextPosX, nextPosY, nextPosZ],
          baseRot: [nextRotX, nextRotY, nextRotZ],
          baseScale: [nextScaleX, nextScaleY, nextScaleZ],
          spinRad: [0, 0, 0],
          hasSpin: false,
          keyframes: ov.keyframes,
          kfBase: {
            pos: [nextPosX, nextPosY, nextPosZ],
            rotRad: [nextRotX, nextRotY, nextRotZ],
            scale: [nextScaleX, nextScaleY, nextScaleZ],
            opacity: 1,
            color: '#CBD5E1',
          },
          kfScratch: {
            posX: nextPosX,
            posY: nextPosY,
            posZ: nextPosZ,
            rotX: nextRotX,
            rotY: nextRotY,
            rotZ: nextRotZ,
            scaleX: nextScaleX,
            scaleY: nextScaleY,
            scaleZ: nextScaleZ,
            opacity: 1,
            color: '#CBD5E1',
          },
          motionTracks: [],
          motionScratch: {
            posX: 0,
            posY: 0,
            posZ: 0,
            rotX: 0,
            rotY: 0,
            rotZ: 0,
            scaleAddX: 0,
            scaleAddY: 0,
            scaleAddZ: 0,
          },
          springSpec: normalizeWebgl3dSpringFollow(false),
          springScratch: { posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0 },
          audioTracks: [],
          audioScratch: {
            posYAdd: 0,
            rotXAdd: 0,
            scaleXMul: 1,
            scaleYMul: 1,
            scaleZMul: 1,
            emissiveIntensity: null,
          },
          audioDriveTracks: [],
          audioDriveScratch: createAudioDriveEvalScratch(),
          physicsMotionSpec: normalizeWebgl3dPhysicsMotion(false),
          physicsMotionScratch: createPhysicsMotionScratch(),
          baseEmissiveIntensity: 0,
          blinkSpec: normalizeWebgl3dBlink(false),
          gazeSpec: normalizeWebgl3dGaze(false),
          gazeTargetGroup: null,
          gazeScratch: { pitchAdd: 0, yawAdd: 0 },
          footLockSpec: normalizeWebgl3dFootLock(false),
          footLockScratch: { deltaY: 0, locked: false, flattenTilt: false },
          expressionTrack: null,
          expressionRole: null,
          expressionMeshId: rec.meshId,
          expressionScratch: {
            scaleXMul: 1,
            scaleYMul: 1,
            scaleZMul: 1,
            posXAdd: 0,
            posYAdd: 0,
            rotXRadAdd: 0,
            rotYRadAdd: 0,
            rotZRadAdd: 0,
            emissiveAdd: 0,
            opacityOverride: null,
          },
          trailHandle: null,
          evalPos: [nextPosX, nextPosY, nextPosZ],
          evalRot: [nextRotX, nextRotY, nextRotZ],
          colorMaterial: null,
          hasColorKeyframes: false,
          hasOpacityKeyframes: false,
          scratchColor: null,
          isInactiveOverride: false,
        };
        state.animatedMeshes.push(ovEntry);
      } else {
        ovEntry.isInactiveOverride = false;
        ovEntry.basePos[0] = nextPosX;
        ovEntry.basePos[1] = nextPosY;
        ovEntry.basePos[2] = nextPosZ;
        ovEntry.baseRot[0] = nextRotX;
        ovEntry.baseRot[1] = nextRotY;
        ovEntry.baseRot[2] = nextRotZ;
        ovEntry.baseScale[0] = nextScaleX;
        ovEntry.baseScale[1] = nextScaleY;
        ovEntry.baseScale[2] = nextScaleZ;
        ovEntry.kfBase.pos[0] = nextPosX;
        ovEntry.kfBase.pos[1] = nextPosY;
        ovEntry.kfBase.pos[2] = nextPosZ;
        ovEntry.kfBase.rotRad[0] = nextRotX;
        ovEntry.kfBase.rotRad[1] = nextRotY;
        ovEntry.kfBase.rotRad[2] = nextRotZ;
        ovEntry.kfBase.scale[0] = nextScaleX;
        ovEntry.kfBase.scale[1] = nextScaleY;
        ovEntry.kfBase.scale[2] = nextScaleZ;
        ovEntry.keyframes = ov.keyframes;
      }
    }
  }
}

function syncCameraPathCurvesOnState(
  THREE: typeof ThreeNS,
  state: SharedWebgl3dState,
  cameraPath: NormalizedWebgl3dCameraPath,
): void {
  state.activeCameraCurve = null;
  state.activeLookAtCurve = null;
  state.activeStaticCameraPos = null;
  state.activeStaticLookAtPoint = null;
  if (!cameraPath.enabled || cameraPath.waypoints.length === 0) return;

  const wp0 = cameraPath.waypoints[0];
  state.activeStaticCameraPos = [wp0[0], wp0[1], wp0[2]];
  if (!isDegeneratePathPolyline(cameraPath.waypoints)) {
    const camPts = cameraPath.waypoints.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const camCurve = new THREE.CatmullRomCurve3(
      camPts,
      cameraPath.closed,
      'catmullrom',
      cameraPath.tension,
    );
    const camLen = camCurve.getLength();
    if (Number.isFinite(camLen) && camLen >= WEBGL3D_MIN_PATH_CURVE_LENGTH) {
      state.activeCameraCurve = camCurve;
    }
  }

  if (cameraPath.lookAtPath.length >= 1) {
    const lp0 = cameraPath.lookAtPath[0];
    if (isDegeneratePathPolyline(cameraPath.lookAtPath)) {
      state.activeStaticLookAtPoint = [lp0[0], lp0[1], lp0[2]];
    } else {
      const lookPts = cameraPath.lookAtPath.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      const lookCurve = new THREE.CatmullRomCurve3(
        lookPts,
        cameraPath.closed,
        'catmullrom',
        cameraPath.tension,
      );
      const lookLen = lookCurve.getLength();
      if (Number.isFinite(lookLen) && lookLen >= WEBGL3D_MIN_PATH_CURVE_LENGTH) {
        state.activeLookAtCurve = lookCurve;
      } else {
        state.activeStaticLookAtPoint = [lp0[0], lp0[1], lp0[2]];
      }
    }
  }
}

function evaluateActiveCameraPathOnStateCamera(
  state: SharedWebgl3dState,
  cameraPath: NormalizedWebgl3dCameraPath,
  fallbackPos: readonly [number, number, number],
  fallbackTarget: readonly [number, number, number],
  t: number,
  kfT: number,
  aspect: number,
  shakeOut: Webgl3dCameraShakeOut,
  extraRollDeg: number,
): number {
  const camera = state.camera;
  if (!camera) return fallbackTarget[1];

  const u = evaluateCameraPathEasing(
    kfT,
    cameraPath.easing,
    cameraPath.cubicBezier,
  );
  const lookAheadU = cameraPath.closed
    ? (u + cameraPath.lookAhead) % 1
    : clamp(u + cameraPath.lookAhead, 0, 1);

  const curve = state.activeCameraCurve;
  if (curve) {
    curve.getPointAt(u, state.scratchVecA);
    curve.getTangentAt(u, state.scratchVecC);
    curve.getTangentAt(lookAheadU, state.scratchVecD);
  }
  if (
    !curve ||
    !Number.isFinite(state.scratchVecA.x) ||
    !Number.isFinite(state.scratchVecA.y) ||
    !Number.isFinite(state.scratchVecA.z)
  ) {
    const sp = state.activeStaticCameraPos ?? fallbackPos;
    state.scratchVecA.set(sp[0], sp[1], sp[2]);
    state.scratchVecC.set(0, 0, -1);
    state.scratchVecD.set(0, 0, -1);
  }
  if (
    !Number.isFinite(state.scratchVecC.x) ||
    !Number.isFinite(state.scratchVecC.y) ||
    !Number.isFinite(state.scratchVecC.z)
  ) {
    state.scratchVecC.set(0, 0, -1);
  }
  if (
    !Number.isFinite(state.scratchVecD.x) ||
    !Number.isFinite(state.scratchVecD.y) ||
    !Number.isFinite(state.scratchVecD.z)
  ) {
    state.scratchVecD.copy(state.scratchVecC);
  }

  const isStationaryLookAt =
    !state.activeLookAtCurve && state.activeStaticLookAtPoint !== null;
  if (state.activeLookAtCurve) {
    state.activeLookAtCurve.getPointAt(u, state.scratchVecB);
    if (
      !Number.isFinite(state.scratchVecB.x) ||
      !Number.isFinite(state.scratchVecB.y) ||
      !Number.isFinite(state.scratchVecB.z)
    ) {
      const lp = cameraPath.lookAtPath[0] ?? fallbackTarget;
      state.scratchVecB.set(lp[0], lp[1], lp[2]);
    }
  } else if (state.activeStaticLookAtPoint) {
    state.scratchVecB.set(
      state.activeStaticLookAtPoint[0],
      state.activeStaticLookAtPoint[1],
      state.activeStaticLookAtPoint[2],
    );
  } else if (curve) {
    if (!cameraPath.closed && lookAheadU <= u + 1e-4) {
      state.scratchVecB.copy(state.scratchVecA).addScaledVector(state.scratchVecC, 4);
    } else {
      curve.getPointAt(lookAheadU, state.scratchVecB);
    }
  } else {
    state.scratchVecB.set(fallbackTarget[0], fallbackTarget[1], fallbackTarget[2]);
  }

  const effectiveBankStrength =
    isStationaryLookAt && Math.abs(cameraPath.rollDeg) <= 1e-4
      ? 0
      : cameraPath.bankStrength;
  const bankRoll = evaluateCameraBankRollDeg(
    state.scratchVecC.x,
    state.scratchVecC.z,
    state.scratchVecD.x,
    state.scratchVecD.z,
    effectiveBankStrength,
    cameraPath.maxRollDeg,
    cameraPath.rollDeg,
  );
  const driftOut = evaluateCameraDriftInto(
    cameraPath.drift,
    t,
    state.cameraDriftScratch,
  );

  camera.aspect = aspect;
  if (cameraPath.fov !== null) {
    camera.fov = cameraPath.fov;
  }

  // Position (with clamped world-space drift) strictly precedes camera.lookAt(targetPos)
  // so centered targets remain aimed cleanly without sideways yaw/drift swing.
  camera.position.set(
    state.scratchVecA.x + shakeOut.posX + driftOut.posX,
    state.scratchVecA.y + shakeOut.posY + driftOut.posY,
    state.scratchVecA.z + shakeOut.posZ + driftOut.posZ,
  );
  camera.lookAt(
    state.scratchVecB.x + shakeOut.posX * 0.35,
    state.scratchVecB.y + shakeOut.posY * 0.35,
    state.scratchVecB.z,
  );
  const combinedPathRoll = clamp(
    bankRoll + extraRollDeg + shakeOut.rollDeg,
    WEBGL3D_CAMERA_ROLL_MIN,
    WEBGL3D_CAMERA_ROLL_MAX,
  );
  if (Math.abs(combinedPathRoll) > 0.01) {
    camera.rotateZ((combinedPathRoll * Math.PI) / 180);
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return state.scratchVecB.y;
}

function applyShotOverlayToState(
  state: SharedWebgl3dState,
  config: NormalizedWebgl3dConfig,
  backW: number,
  backH: number,
  shotId?: string,
  isReusingMountedWorld = false,
  assetLibraryMedia?: Record<string, unknown> | null,
): void {
  const { THREE } = state;
  clearShotOverlayState(state);

  if (!state.shotOverlayGroup && state.scene) {
    state.shotOverlayGroup = new THREE.Group();
    state.scene.add(state.shotOverlayGroup);
  }

  if (state.camera) {
    state.camera.fov = config.cameraFov;
    state.camera.far = config.cameraFar;
    state.camera.aspect = backW / Math.max(1, backH);
    state.camera.updateProjectionMatrix();
  }
  if (state.reflectionCamera) {
    state.reflectionCamera.fov = config.cameraFov;
    state.reflectionCamera.far = config.cameraFar;
    state.reflectionCamera.updateProjectionMatrix();
  }

  syncCameraPathCurvesOnState(THREE, state, config.cameraPath);

  const envOv = config.sharedWorld.environmentOverrides;
  const mergedLightOverrides =
    envOv.lights.length > 0
      ? [...config.sharedWorld.lightOverrides, ...envOv.lights]
      : config.sharedWorld.lightOverrides;
  applyLightOverridesToState(state, mergedLightOverrides);
  applyMeshOverridesToState(state, config.meshOverrides);
  // Batch 6: sharedWorld.hideMeshes applied after baseline reset + meshOverrides
  for (let hi = 0; hi < config.sharedWorld.hideMeshes.length; hi++) {
    const hRec = state.baseMeshRecords.get(config.sharedWorld.hideMeshes[hi]);
    if (!hRec) continue;
    hRec.pivotGroup.visible = false;
    if (hRec.cullNode) {
      hRec.cullNode.hiddenByOverride = true;
    }
  }
  // Batch 6: Scrub-safe environmentOverrides (always restore Shot 1 baseline first)
  if (state.baseBackgroundColor) {
    state.activeWorldBackgroundColor = state.baseBackgroundColor;
  }
  if (state.scene && !config.transparent) {
    state.scene.background = state.baseBackgroundObj;
  }
  if (state.scene) {
    if (state.baseFogState?.enabled) {
      if (state.scene.fog instanceof THREE.FogExp2) {
        state.scene.fog.color.set(state.baseFogState.colorHex);
        state.scene.fog.density = state.baseFogState.density;
      } else {
        state.scene.fog = new THREE.FogExp2(state.baseFogState.colorHex, state.baseFogState.density);
      }
    } else {
      state.scene.fog = null;
    }
  }
  state.activeSkyDomeVisible = state.baseSkyDomeVisible;
  if (state.skyDomeMesh) {
    state.skyDomeMesh.visible = !config.transparent && state.baseSkyDomeVisible;
    if (state.baseSkyDomeUniforms && state.skyDomeMesh.material instanceof THREE.ShaderMaterial) {
      const u = state.skyDomeMesh.material.uniforms;
      const bs = state.baseSkyDomeUniforms;
      u.uTopColor?.value?.set?.(bs.topHex);
      u.uHorizonColor?.value?.set?.(bs.horizonHex);
      u.uBottomColor?.value?.set?.(bs.bottomHex);
      u.uSunDir?.value?.set?.(bs.sunDir[0], bs.sunDir[1], bs.sunDir[2])?.normalize?.();
      if (u.uSunSize) u.uSunSize.value = bs.sunSize;
      if (u.uSunHalo) u.uSunHalo.value = bs.sunHalo;
      u.uSunColor?.value?.set?.(bs.sunColorHex);
      if (u.uStarDensity) u.uStarDensity.value = bs.starDensity;
      if (u.uCloudsEnabled) u.uCloudsEnabled.value = bs.cloudsEnabled;
      if (u.uCloudCoverage) u.uCloudCoverage.value = bs.cloudCoverage;
      if (u.uCloudSpeed) u.uCloudSpeed.value = bs.cloudSpeed;
      if (u.uCloudScale) u.uCloudScale.value = bs.cloudScale;
      u.uCloudColor?.value?.set?.(bs.cloudColorHex);
      if (u.uCloudOpacity) u.uCloudOpacity.value = bs.cloudOpacity;
    }
  }
  state.envPostProcessDisabled = false;
  state.bloomComposer?.setPostProcessOverrides?.(null);

  if (envOv.enabled) {
    if (envOv.background) {
      state.activeWorldBackgroundColor = envOv.background;
      if (state.scene && !config.transparent) {
        state.scene.background = new THREE.Color(envOv.background);
      }
    }
    if (envOv.fog !== null && state.scene) {
      if (envOv.fog === false || (typeof envOv.fog === 'object' && envOv.fog.enabled === false)) {
        state.scene.fog = null;
      } else {
        const fogObj = typeof envOv.fog === 'object' ? envOv.fog : {};
        const fogCol =
          typeof fogObj.color === 'string' && HEX_6_RE.test(fogObj.color.trim())
            ? fogObj.color.trim().toUpperCase()
            : (state.baseFogState?.colorHex ?? envOv.background ?? config.backgroundColor);
        const fogDens = isFiniteNum(fogObj.density)
          ? clamp(fogObj.density, 0.002, 0.25)
          : (state.baseFogState?.density ?? 0.045);
        if (state.scene.fog instanceof THREE.FogExp2) {
          state.scene.fog.color.set(fogCol);
          state.scene.fog.density = fogDens;
        } else {
          state.scene.fog = new THREE.FogExp2(fogCol, fogDens);
        }
      }
    }
    if (envOv.hdriSky !== null) {
      if (
        envOv.hdriSky === false ||
        (typeof envOv.hdriSky === 'object' && envOv.hdriSky.enabled === false)
      ) {
        state.activeSkyDomeVisible = false;
        if (state.skyDomeMesh) state.skyDomeMesh.visible = false;
      } else {
        if (!state.skyDomeMesh && state.scene && !config.transparent) {
          const dome = buildSkyDomeMesh(THREE, config, state.disposables);
          state.scene.add(dome.mesh);
          state.skyDomeMesh = dome.mesh;
          state.skyDomeTimeUniform = dome.timeUniform;
          // Preserve baseSkyDomeVisible = false so scrubbing back to Shot 1 hides Shot 2's added skyDome.
          if (!state.baseSkyDomeUniforms && dome.mesh.material instanceof THREE.ShaderMaterial) {
            const u = dome.mesh.material.uniforms;
            const sd = u.uSunDir?.value;
            state.baseSkyDomeUniforms = {
              topHex: config.skyTopColor,
              horizonHex: config.skyHorizonColor,
              bottomHex: config.skyBottomColor,
              sunDir: sd ? [sd.x, sd.y, sd.z] : [...config.skyDome.sunDir],
              sunSize: config.skyDome.sunSize,
              sunHalo: config.skyDome.sunHalo,
              sunColorHex: config.skyDome.sunColor,
              starDensity: config.skyDome.starDensity,
              cloudsEnabled: config.skyDome.cloudsEnabled ? 1 : 0,
              cloudCoverage: config.skyDome.cloudCoverage,
              cloudSpeed: config.skyDome.cloudSpeed,
              cloudScale: config.skyDome.cloudScale,
              cloudColorHex: config.skyDome.cloudColor,
              cloudOpacity: config.skyDome.cloudOpacity,
            };
          }
        }
        if (state.skyDomeMesh) {
          state.activeSkyDomeVisible = true;
          state.skyDomeMesh.visible = !config.transparent;
          if (state.skyDomeMesh.material instanceof THREE.ShaderMaterial) {
            const u = state.skyDomeMesh.material.uniforms;
            if (typeof envOv.hdriSky === 'string' && HEX_6_RE.test(envOv.hdriSky.trim())) {
              u.uTopColor?.value?.set?.(envOv.hdriSky.trim().toUpperCase());
            } else if (typeof envOv.hdriSky === 'object') {
              const skyObj = envOv.hdriSky as Webgl3dHdriSkySpec;
              if (typeof skyObj.topColor === 'string' && HEX_6_RE.test(skyObj.topColor.trim())) {
                u.uTopColor?.value?.set?.(skyObj.topColor.trim().toUpperCase());
              }
              if (typeof skyObj.horizonColor === 'string' && HEX_6_RE.test(skyObj.horizonColor.trim())) {
                u.uHorizonColor?.value?.set?.(skyObj.horizonColor.trim().toUpperCase());
              }
              if (typeof skyObj.bottomColor === 'string' && HEX_6_RE.test(skyObj.bottomColor.trim())) {
                u.uBottomColor?.value?.set?.(skyObj.bottomColor.trim().toUpperCase());
              }
              if (skyObj.sunDir !== undefined && u.uSunDir?.value) {
                const sd = toVec3Tuple(skyObj.sunDir, [0.45, 0.35, -0.82]);
                const len = Math.hypot(sd[0], sd[1], sd[2]);
                if (len > 1e-4) {
                  u.uSunDir.value.set(sd[0] / len, sd[1] / len, sd[2] / len);
                }
              }
              if (isFiniteNum(skyObj.sunSize) && u.uSunSize) {
                u.uSunSize.value = clamp(skyObj.sunSize, 0, 0.35);
              }
              if (isFiniteNum(skyObj.sunHalo) && u.uSunHalo) {
                u.uSunHalo.value = clamp(skyObj.sunHalo, 0, 1);
              }
              if (typeof skyObj.sunColor === 'string' && HEX_6_RE.test(skyObj.sunColor.trim())) {
                u.uSunColor?.value?.set?.(skyObj.sunColor.trim().toUpperCase());
              }
              if (isFiniteNum(skyObj.starDensity) && u.uStarDensity) {
                u.uStarDensity.value = clamp(skyObj.starDensity, 0, 1);
              }
              if (skyObj.clouds !== undefined) {
                if (typeof skyObj.clouds === 'boolean') {
                  if (u.uCloudsEnabled) u.uCloudsEnabled.value = skyObj.clouds ? 1.0 : 0.0;
                } else if (skyObj.clouds && typeof skyObj.clouds === 'object') {
                  const cl = skyObj.clouds as Webgl3dSkyCloudsSpec;
                  if (u.uCloudsEnabled) u.uCloudsEnabled.value = cl.enabled === false ? 0.0 : 1.0;
                  if (isFiniteNum(cl.coverage) && u.uCloudCoverage) u.uCloudCoverage.value = clamp(cl.coverage, 0.05, 0.95);
                  if (isFiniteNum(cl.speed) && u.uCloudSpeed) u.uCloudSpeed.value = clamp(cl.speed, 0, 0.3);
                  if (isFiniteNum(cl.scale) && u.uCloudScale) u.uCloudScale.value = clamp(cl.scale, 0.5, 8);
                  if (typeof cl.color === 'string' && HEX_6_RE.test(cl.color.trim())) {
                    u.uCloudColor?.value?.set?.(cl.color.trim().toUpperCase());
                  }
                  if (isFiniteNum(cl.opacity) && u.uCloudOpacity) u.uCloudOpacity.value = clamp(cl.opacity, 0.05, 1);
                }
              }
            }
          }
        }
      }
    }
    if (envOv.postProcess !== null) {
      if (
        envOv.postProcess === false ||
        (typeof envOv.postProcess === 'object' && envOv.postProcess.enabled === false)
      ) {
        state.envPostProcessDisabled = true;
        state.bloomComposer?.setPostProcessOverrides?.({ enabled: false });
      } else if (typeof envOv.postProcess === 'object') {
        const ppObj = envOv.postProcess;
        const cgObj =
          ppObj.colorGrade && typeof ppObj.colorGrade === 'object'
            ? (ppObj.colorGrade as Record<string, unknown>)
            : null;
        const blObj =
          ppObj.bloom && typeof ppObj.bloom === 'object'
            ? (ppObj.bloom as Record<string, unknown>)
            : null;
        state.bloomComposer?.setPostProcessOverrides?.({
          enabled: true,
          bloomStrength: isFiniteNum(blObj?.strength) ? blObj!.strength : undefined,
          contrast: isFiniteNum(cgObj?.contrast) ? cgObj!.contrast : undefined,
          saturation: isFiniteNum(cgObj?.saturation) ? cgObj!.saturation : undefined,
          temperature: isFiniteNum(cgObj?.temperature) ? cgObj!.temperature : undefined,
          tint: isFiniteNum(cgObj?.tint) ? cgObj!.tint : undefined,
          vignette: isFiniteNum(cgObj?.vignette) ? cgObj!.vignette : undefined,
          filmGrain: isFiniteNum(ppObj.filmGrain) ? ppObj.filmGrain : undefined,
          chromaticAberration: isFiniteNum(ppObj.chromaticAberration)
            ? ppObj.chromaticAberration
            : undefined,
        });
      }
    }
  }

  // When reusing a mounted sharedWorld, swap shot-level clipPlanes via renderer global clippingPlanes
  if (isReusingMountedWorld && state.renderer) {
    if (config.clipPlanes.length > 0 && state.shotOverlayGroup) {
      const overlayPlanes: ThreeNS.Plane[] = [];
      for (let ci = 0; ci < config.clipPlanes.length && ci < WEBGL3D_MAX_SHOT_CLIP_PLANES; ci++) {
        const cpSpec = config.clipPlanes[ci];
        const plane = new THREE.Plane(
          new THREE.Vector3(cpSpec.normal[0], cpSpec.normal[1], cpSpec.normal[2]),
          cpSpec.constant,
        );
        let helperMesh: ThreeNS.Mesh | null = null;
        if (cpSpec.helper.visible) {
          const hGeo = new THREE.PlaneGeometry(cpSpec.helper.size, cpSpec.helper.size);
          const hMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(cpSpec.helper.color),
            opacity: cpSpec.helper.opacity,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            clippingPlanes: [],
          });
          helperMesh = new THREE.Mesh(hGeo, hMat);
          helperMesh.position.set(
            -cpSpec.normal[0] * cpSpec.constant,
            -cpSpec.normal[1] * cpSpec.constant,
            -cpSpec.normal[2] * cpSpec.constant,
          );
          helperMesh.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 0, 1),
            new THREE.Vector3(cpSpec.normal[0], cpSpec.normal[1], cpSpec.normal[2]),
          );
          state.shotOverlayGroup.add(helperMesh);
          state.shotOverlayDisposables.push(hGeo, hMat);
        }
        overlayPlanes.push(plane);
        state.shotOverlayClipPlanes.push({ spec: cpSpec, plane, helperMesh });
      }
      state.renderer.localClippingEnabled = true;
      state.renderer.clippingPlanes = overlayPlanes;
    } else if ('clippingPlanes' in state.renderer) {
      state.renderer.clippingPlanes = [];
    }
  }

  // Mount disposable shot-local deltaMeshes into shotOverlayGroup
  if (state.shotOverlayGroup && config.deltaMeshes.length > 0) {
    const disableTransmission = state.isSoftwareGl || !config.quality.allowTransmission;
    const isDraftMode = config.quality.enabled && config.quality.mode === 'draft';
    const maxAniso = state.renderer.capabilities?.getMaxAnisotropy ? state.renderer.capabilities.getMaxAnisotropy() : 4;
    const dummyMapCounter = { count: 0 };
    const dummyRimCounter = { count: 0 };

    for (let i = 0; i < config.deltaMeshes.length; i++) {
      const ms = config.deltaMeshes[i];
      if (!ms || typeof ms !== 'object') continue;
      const pivotGroup = new THREE.Group();
      const meshIdTrimmed = typeof ms.id === 'string' ? ms.id.trim() : '';
      if (meshIdTrimmed) {
        state.meshIdToPivotGroup.set(meshIdTrimmed, pivotGroup);
        state.shotOverlayRegisteredIds.push(meshIdTrimmed);
      }
      const pos = toVec3Tuple(ms.position, [0, 0, 0]);
      if (
        ms.snapToTerrain === true &&
        state.activeTerrain &&
        ms.geometry !== 'terrain' &&
        !(typeof ms.parentId === 'string' && ms.parentId.trim())
      ) {
        const snapYOff = isFiniteNum(ms.yOffset) ? clamp(ms.yOffset, -50, 50) : 0;
        pos[1] = sampleMountedTerrainHeight(state.activeTerrain, pos[0], pos[2]) + snapYOff;
      }
      const pivotOffset = toVec3Tuple(ms.pivotOffset, [0, 0, 0]);
      const rotDeg = toVec3Tuple(ms.rotationDeg, [0, 0, 0]);
      const scaleTuple = normalizeScaleTuple(ms.scale, [1, 1, 1]);
      const baseRot: [number, number, number] = [
        (rotDeg[0] * Math.PI) / 180,
        (rotDeg[1] * Math.PI) / 180,
        (rotDeg[2] * Math.PI) / 180,
      ];
      pivotGroup.position.set(
        pos[0] + pivotOffset[0],
        pos[1] + pivotOffset[1],
        pos[2] + pivotOffset[2],
      );
      pivotGroup.rotation.set(baseRot[0], baseRot[1], baseRot[2]);
      pivotGroup.scale.set(scaleTuple[0], scaleTuple[1], scaleTuple[2]);

      const kfs = normalizeWebgl3dKeyframes(ms.keyframes);
      const motionTracks = normalizeWebgl3dProceduralMotion(ms.proceduralMotion);
      const deltaPhysics = normalizeWebgl3dPhysicsMotion(ms.physicsMotion);
      const deltaCloth = normalizeWebgl3dClothWave(ms.clothWave);
      let colorMaterial: (ThreeNS.MeshStandardMaterial | ThreeNS.MeshPhysicalMaterial | ThreeNS.MeshToonMaterial) | null = null;
      const hasColorKeyframes = kfs.some((k) => k.color !== undefined);
      const hasOpacityKeyframes = kfs.some((k) => k.opacity !== undefined);

      if (ms.kind !== 'group') {
        try {
          const geom = buildGeometry(
            THREE,
            ms,
            undefined,
            deltaCloth.enabled ? deltaCloth.segments : undefined,
            config.quality,
          );
          state.shotOverlayDisposables.push(geom);
          const sharedMat = ms.materialId ? state.materialMap.get(ms.materialId) : undefined;
          const deltaRimSpec = normalizeWebgl3dEmissiveRim(
            ms.rimLight !== undefined ? ms.rimLight : ms.emissiveRim,
          );
          const deltaSurfaceNoiseSpec = normalizeWebgl3dSurfaceNoise(ms.surfaceNoise);
          const deltaTerrainMicro =
            ms.geometry === 'terrain'
              ? normalizeWebgl3dTerrainMicroNoise(
                  ms.microNoise !== undefined ? ms.microNoise : ms.terrain?.microNoise,
                )
              : null;
          let mat: ThreeNS.Material;
          if (sharedMat) {
            mat =
              hasColorKeyframes ||
              hasOpacityKeyframes ||
              deltaCloth.enabled ||
              deltaRimSpec.enabled ||
              deltaSurfaceNoiseSpec.enabled ||
              Boolean(deltaTerrainMicro?.enabled)
                ? sharedMat.clone()
                : sharedMat;
            if (mat !== sharedMat) state.shotOverlayDisposables.push(mat);
          } else {
            mat = buildMaterial(THREE, ms.material, state.shotOverlayDisposables, {
              isSoftwareGl: disableTransmission,
              isDraft: isDraftMode,
              maxAnisotropy: maxAniso,
              canvasMapCounter: dummyMapCounter,
              emissiveRimCounter: dummyRimCounter,
              transparentCanvas: config.transparent,
              qualityMode: config.quality.enabled ? config.quality.mode : null,
              assetLibraryMedia,
            });
          }
          if (deltaCloth.enabled && (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshToonMaterial)) {
            const deltaClothUniform = attachClothWaveToMaterial(THREE, mat, deltaCloth, []);
            state.shotOverlayClothWaveEntries.push({ timeUniform: deltaClothUniform, object: pivotGroup });
          }
          if (deltaSurfaceNoiseSpec.enabled) {
            mat = attachSurfaceNoiseToMaterial(THREE, mat, deltaSurfaceNoiseSpec, {
              isSharedMaterial: Boolean(sharedMat && mat === sharedMat),
              disposables: state.shotOverlayDisposables,
            });
          }
          if (deltaTerrainMicro?.enabled) {
            mat = attachSurfaceNoiseToMaterial(
              THREE,
              mat,
              terrainMicroNoiseToSurfaceNoise(deltaTerrainMicro),
              {
                isSharedMaterial: Boolean(sharedMat && mat === sharedMat),
                disposables: state.shotOverlayDisposables,
              },
            );
          }
          if (deltaRimSpec.enabled) {
            attachEmissiveRimToMaterial(THREE, mat, deltaRimSpec);
          }
          if (
            (hasColorKeyframes || hasOpacityKeyframes) &&
            (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshToonMaterial)
          ) {
            colorMaterial = mat;
          }
          const deltaMesh = new THREE.Mesh(geom, mat);
          if (pivotOffset[0] !== 0 || pivotOffset[1] !== 0 || pivotOffset[2] !== 0) {
            deltaMesh.position.set(-pivotOffset[0], -pivotOffset[1], -pivotOffset[2]);
          }
          deltaMesh.castShadow = state.allowShadowsThisScene && ms.castShadow !== false;
          deltaMesh.receiveShadow =
            state.allowShadowsThisScene &&
            (deltaCloth.enabled ? ms.receiveShadow === true : ms.receiveShadow !== false);
          pivotGroup.add(deltaMesh);
        } catch (deltaErr) {
          recordWebgl3dRuntimeError({
            scope: 'mesh',
            shotId,
            itemId: meshIdTrimmed || `delta_${i}`,
            error: deltaErr,
          });
        }
      }

      state.shotOverlayGroup.add(pivotGroup);

      const cullDist = normalizeWebgl3dCullDistance(ms.cullDistance);
      if (cullDist !== null) {
        state.shotOverlayCullableNodes.push({
          object: pivotGroup,
          cullDistSq: cullDist * cullDist,
        });
      }

      const hasSpin = Boolean(ms.spinDegPerSec);
      if (hasSpin || kfs.length > 0 || motionTracks.length > 0 || deltaPhysics.enabled) {
        const spinDeg = hasSpin ? toVec3Tuple(ms.spinDegPerSec, [0, 0, 0]) : [0, 0, 0];
        const baseOpacity = colorMaterial ? colorMaterial.opacity : 1;
        const baseColor = colorMaterial ? `#${colorMaterial.color.getHexString().toUpperCase()}` : '#CBD5E1';
        state.shotOverlayAnimatedMeshes.push({
          meshIndex: i,
          parentMeshIndex: -1,
          pivotGroup,
          pivotOffset,
          basePos: pos,
          baseRot,
          baseScale: scaleTuple,
          spinRad: [
            (spinDeg[0] * Math.PI) / 180,
            (spinDeg[1] * Math.PI) / 180,
            (spinDeg[2] * Math.PI) / 180,
          ],
          hasSpin,
          keyframes: kfs,
          kfBase: { pos, rotRad: baseRot, scale: scaleTuple, opacity: baseOpacity, color: baseColor },
          kfScratch: {
            posX: pos[0],
            posY: pos[1],
            posZ: pos[2],
            rotX: baseRot[0],
            rotY: baseRot[1],
            rotZ: baseRot[2],
            scaleX: scaleTuple[0],
            scaleY: scaleTuple[1],
            scaleZ: scaleTuple[2],
            opacity: baseOpacity,
            color: baseColor,
          },
          motionTracks,
          motionScratch: {
            posX: 0,
            posY: 0,
            posZ: 0,
            rotX: 0,
            rotY: 0,
            rotZ: 0,
            scaleAddX: 0,
            scaleAddY: 0,
            scaleAddZ: 0,
          },
          springSpec: normalizeWebgl3dSpringFollow(false),
          springScratch: { posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0 },
          audioTracks: [],
          audioScratch: { posYAdd: 0, rotXAdd: 0, scaleXMul: 1, scaleYMul: 1, scaleZMul: 1, emissiveIntensity: null },
          audioDriveTracks: [],
          audioDriveScratch: createAudioDriveEvalScratch(),
          physicsMotionSpec: deltaPhysics,
          physicsMotionScratch: createPhysicsMotionScratch(),
          baseEmissiveIntensity: 0,
          blinkSpec: normalizeWebgl3dBlink(false),
          gazeSpec: normalizeWebgl3dGaze(false),
          gazeTargetGroup: null,
          gazeScratch: { pitchAdd: 0, yawAdd: 0 },
          footLockSpec: normalizeWebgl3dFootLock(false),
          footLockScratch: { deltaY: 0, locked: false, flattenTilt: false },
          expressionTrack: null,
          expressionRole: null,
          expressionMeshId: meshIdTrimmed,
          expressionScratch: {
            scaleXMul: 1,
            scaleYMul: 1,
            scaleZMul: 1,
            posXAdd: 0,
            posYAdd: 0,
            rotXRadAdd: 0,
            rotYRadAdd: 0,
            rotZRadAdd: 0,
            emissiveAdd: 0,
            opacityOverride: null,
          },
          trailHandle: null,
          evalPos: [pos[0], pos[1], pos[2]],
          evalRot: [baseRot[0], baseRot[1], baseRot[2]],
          colorMaterial,
          hasColorKeyframes,
          hasOpacityKeyframes,
          scratchColor: colorMaterial && hasColorKeyframes ? new THREE.Color() : null,
        });
      }
    }
  }

  state.cameraTargetGroup =
    config.cameraPreset.enabled && config.cameraPreset.targetMeshId
      ? state.meshIdToPivotGroup.get(config.cameraPreset.targetMeshId) ?? null
      : null;
}

function syncShotSceneOrSharedWorldState(
  state: SharedWebgl3dState,
  shot: unknown,
  width: number,
  height: number,
  transparentOverride: boolean,
  syncOpts?: {
    isFinalExport?: boolean;
    exportFullRes3d?: boolean;
    assetLibraryMedia?: Record<string, unknown> | null;
  },
): {
  config: NormalizedWebgl3dConfig;
  effectiveConfig: NormalizedWebgl3dConfig;
  effectiveTransparent: boolean;
  backing: { width: number; height: number };
  reused: boolean;
  rebuilt: boolean;
} {
  const shotRec = shot as { shotId?: string; webgl3d?: unknown; scene3d?: unknown; assetLibrary?: { media?: Record<string, unknown> } };
  const rawCfg = shotRec.webgl3d ?? shotRec.scene3d;
  const config = normalizeWebgl3dConfig(rawCfg, { isSoftwareGl: state.isSoftwareGl });
  const effectiveTransparent =
    transparentOverride || config.transparent || config.hybridSandwich.forceTransparent3d;
  const effFullRes3d =
    syncOpts?.exportFullRes3d === true || config.exportFullRes3d === true;
  const isOfflineGpuFullRes =
    syncOpts?.isFinalExport === true &&
    effFullRes3d &&
    config.quality.mode !== 'draft' &&
    !state.isSoftwareGl;
  const effResScale = isOfflineGpuFullRes
    ? (config.rawResolutionScale !== null ? config.rawResolutionScale : 1.0)
    : config.quality.enabled
      ? Math.min(config.resolutionScale, config.quality.resolutionScaleCap)
      : config.resolutionScale;
  const backing = computeWebgl3dBackingSize(width, height, effResScale, {
    isOfflineExport: syncOpts?.isFinalExport === true,
    exportFullRes3d: effFullRes3d,
    qualityMode: config.quality.enabled ? config.quality.mode : null,
    isSoftwareGl: state.isSoftwareGl,
  });

  if (state.canvas && (state.canvas.width !== backing.width || state.canvas.height !== backing.height)) {
    state.renderer.setSize(backing.width, backing.height, false);
  }

  const resolvedMediaMap =
    syncOpts?.assetLibraryMedia ?? shotRec.assetLibrary?.media ?? null;

  const effectiveConfig =
    effectiveTransparent && !config.transparent ? { ...config, transparent: true } : config;
  const sceneKey = `${shotRec.shotId || 'shot'}:${backing.width}x${backing.height}:${effectiveTransparent ? 't' : 'o'}:${JSON.stringify(rawCfg || {})}`;
  const rawRec = rawCfg && typeof rawCfg === 'object' ? (rawCfg as Record<string, unknown>) : {};
  const nextWorldKey = computeSharedWorldKey(
    rawCfg,
    effectiveConfig.sharedWorld,
    backing.width,
    backing.height,
    effectiveTransparent,
  );
  const nextShotOverlayKey = JSON.stringify({
    shotId: shotRec.shotId || '',
    camera: rawRec.camera ?? null,
    cameraPath: rawRec.cameraPath ?? null,
    cameraKeyframes: rawRec.cameraKeyframes ?? null,
    cameraPreset: rawRec.cameraPreset ?? null,
    cameraShake: rawRec.cameraShake ?? null,
    clipPlane: rawRec.clipPlane ?? null,
    clipPlanes: rawRec.clipPlanes ?? null,
    worldAnchors: rawRec.worldAnchors ?? null,
    deltaMeshes: effectiveConfig.deltaMeshes,
    lightOverrides: effectiveConfig.sharedWorld.lightOverrides,
    meshOverrides: effectiveConfig.meshOverrides,
    hideMeshes: effectiveConfig.sharedWorld.hideMeshes,
    addMeshes: effectiveConfig.sharedWorld.addMeshes,
    environmentOverrides: effectiveConfig.sharedWorld.environmentOverrides,
  });

  const canReuseWorld = canReuseMountedSharedWorld({
    hasMountedScene: Boolean(state.scene && state.camera),
    activeWorldId: state.activeWorldId,
    activeWorldKey: state.activeWorldKey,
    nextSharedWorld: effectiveConfig.sharedWorld,
    nextWorldKey,
    nextHasBaseGeometry: config.meshes.length > 0,
  });

  if (canReuseWorld && state.activeWorldBackgroundColor) {
    const hasEnvBgOverride = Boolean(effectiveConfig.sharedWorld.environmentOverrides.background);
    const hasShotBgOverride =
      hasEnvBgOverride ||
      (typeof rawRec.backgroundColor === 'string' && HEX_6_RE.test(rawRec.backgroundColor.trim())) ||
      rawRec.mood !== undefined;
    if (hasEnvBgOverride) {
      effectiveConfig.backgroundColor = effectiveConfig.sharedWorld.environmentOverrides.background!;
    } else if (!hasShotBgOverride && effectiveConfig.backgroundColor !== state.activeWorldBackgroundColor) {
      effectiveConfig.backgroundColor = state.baseBackgroundColor || state.activeWorldBackgroundColor;
    }
  }
  applyToneMappingToRenderer(state, effectiveConfig);

  let reused = false;
  let rebuilt = false;
  if (!state.scene || !state.camera) {
    state.hasAnyGazeNode = false;
    rebuildScene(state, effectiveConfig, backing.width, backing.height, shotRec.shotId, resolvedMediaMap);
    state.sceneRebuildCount += 1;
    state.activeSceneKey = sceneKey;
    state.activeWorldId = effectiveConfig.sharedWorld.id;
    state.activeWorldKey = nextWorldKey;
    state.activeMountedShotId = shotRec.shotId || '';
    state.activeMountedShotRef = shot;
    state.activeShotOverlayKey = nextShotOverlayKey;
    rebuilt = true;
  } else if (canReuseWorld) {
    if (state.activeShotOverlayKey !== nextShotOverlayKey) {
      state.worldReuseCount += 1;
      applyShotOverlayToState(state, effectiveConfig, backing.width, backing.height, shotRec.shotId, true, resolvedMediaMap);
      state.activeShotOverlayKey = nextShotOverlayKey;
      state.activeMountedShotId = shotRec.shotId || '';
      state.activeMountedShotRef = shot;
      state.activeSceneKey = sceneKey;
      reused = true;
    }
  } else if (state.activeSceneKey !== sceneKey) {
    state.hasAnyGazeNode = false;
    rebuildScene(state, effectiveConfig, backing.width, backing.height, shotRec.shotId, resolvedMediaMap);
    state.sceneRebuildCount += 1;
    state.activeSceneKey = sceneKey;
    state.activeWorldId = effectiveConfig.sharedWorld.id;
    state.activeWorldKey = nextWorldKey;
    state.activeMountedShotId = shotRec.shotId || '';
    state.activeMountedShotRef = shot;
    state.activeShotOverlayKey = nextShotOverlayKey;
    rebuilt = true;
  }

  return { config, effectiveConfig, effectiveTransparent, backing, reused, rebuilt };
}

/**
 * Synchronous composite hook called inside `drawBlueprint2dScene()` BEFORE the 2D stage layers.
 * - Immediately returns `false` on all legacy 2D/2.5D shots (zero overhead, zero `three` load).
 * - When `engineLayer === "webgl_3d"` and Three.js is not loaded yet, triggers lazy load in background
 *   and returns `false` (graceful 2D fallback until ready).
 * - Once loaded, renders into the single shared offscreen `WebGLRenderer` (`<= 0.75x` internal res, or `1.0x` offline export when `exportFullRes3d` is enabled)
 *   and synchronously blits via `ctx.drawImage()` onto the 2D canvas.
 */
export function drawWebgl3dLayerIfReady(
  ctx: CanvasRenderingContext2D,
  opts: {
    shot: unknown;
    width: number;
    height: number;
    globalSec: number;
    localSec?: number;
    sceneProgress?: number;
    durationSec?: number;
    orbitDeg?: number;
    pitchDeg?: number;
    rollDeg?: number;
    audioLevel?: number;
    audioOpenness?: number;
    audioWidth?: number;
    audioDriveEnvelopes?: AudioDriveEnvelopes | null;
    transparentOverride?: boolean;
    isFinalExport?: boolean;
    exportFullRes3d?: boolean;
    assetLibraryMedia?: Record<string, unknown> | null;
    worldAnchorOut?: ProjectedWorldAnchor[];
    resolveWorldAnchorOpacity?: (anchor: NormalizedWebgl3dWorldAnchor) => number;
    resolveImpulseAtWordSec?: (atWord: string | Record<string, unknown>) => number | null;
  },
): boolean {
  const {
    shot,
    width,
    height,
    globalSec,
    localSec,
    sceneProgress,
    durationSec,
    orbitDeg = 0,
    pitchDeg = 0,
    rollDeg = 0,
    audioLevel = 0,
    audioOpenness,
    audioWidth,
    audioDriveEnvelopes = null,
    transparentOverride = false,
    isFinalExport = false,
    exportFullRes3d = false,
    assetLibraryMedia = null,
    worldAnchorOut,
    resolveWorldAnchorOpacity,
    resolveImpulseAtWordSec,
  } = opts;
  if (!isWebgl3dShot(shot)) return false;

  if (!cachedThreeModule) {
    void preloadWebgl3dAddon();
    return false;
  }

  const rendered = runAddonSafe<boolean>(
    'webgl3dLayerAddon',
    () => {
      const state = ensureSharedRenderer();
      if (!state || state.contextLost) return false;

      const shotRec = shot as { shotId?: string; durationSec?: number; webgl3d?: unknown; scene3d?: unknown };
      const { config, effectiveConfig, effectiveTransparent, backing } =
        syncShotSceneOrSharedWorldState(state, shot, width, height, transparentOverride, {
          isFinalExport,
          exportFullRes3d,
          assetLibraryMedia,
        });

      if (!state.scene || !state.camera) return false;

      const t = isFiniteNum(globalSec) ? globalSec : 0;
      const resolvedShotDur =
        isFiniteNum(durationSec) && durationSec > 0
          ? durationSec
          : isFiniteNum(shotRec.durationSec) && shotRec.durationSec > 0
            ? shotRec.durationSec
            : undefined;
      const effShotDurSec = resolvedShotDur ?? 4;
      const impulseLocalSec =
        isFiniteNum(sceneProgress) && resolvedShotDur !== undefined
          ? clamp(sceneProgress, 0, 1) * resolvedShotDur
          : isFiniteNum(localSec)
            ? Math.max(0, localSec)
            : t;
      const shotLocalSec = isFiniteNum(localSec)
        ? Math.max(0, localSec)
        : isFiniteNum(sceneProgress) && resolvedShotDur !== undefined
          ? clamp(sceneProgress, 0, 1) * resolvedShotDur
          : t;
      const shakeOut = evaluateWebgl3dCameraShake(config.cameraShake, t, state.cameraShakeScratch);
      if (effectiveConfig.cameraImpulses.length > 0) {
        const impOut = evaluateWebgl3dCameraImpulsesInto(
          effectiveConfig.cameraImpulses,
          impulseLocalSec,
          effShotDurSec,
          resolveImpulseAtWordSec,
          state.cameraImpulseScratch,
        );
        shakeOut.posX += impOut.posX;
        shakeOut.posY += impOut.posY;
        shakeOut.posZ += impOut.posZ;
        shakeOut.pitchDeg += impOut.pitchDeg;
        shakeOut.yawDeg += impOut.yawDeg;
        shakeOut.rollDeg += impOut.rollDeg;
      }

      // Sync lightweight camera orbit/pitch/roll from 2D cinematic camera rig + damped 3D shake
      const basePos = config.cameraPos;
      const tgt = config.cameraTarget;
      const relX = basePos[0] - tgt[0];
      const relY = basePos[1] - tgt[1];
      const relZ = basePos[2] - tgt[2];
      const radiusXZ = Math.hypot(relX, relZ);
      const baseYaw = Math.atan2(relX, relZ);
      const yaw = baseYaw + ((orbitDeg + shakeOut.yawDeg) * Math.PI) / 180;
      const pitchOffsetY = Math.sin(((pitchDeg + shakeOut.pitchDeg) * Math.PI) / 180) * Math.max(0.5, radiusXZ * 0.35);

      state.camera.aspect = backing.width / Math.max(1, backing.height);
      if (state.camera.far !== effectiveConfig.cameraFar) {
        state.camera.far = effectiveConfig.cameraFar;
      }
      state.camera.position.set(
        tgt[0] + Math.sin(yaw) * radiusXZ + shakeOut.posX,
        tgt[1] + relY + pitchOffsetY + shakeOut.posY,
        tgt[2] + Math.cos(yaw) * radiusXZ + shakeOut.posZ,
      );
      state.camera.lookAt(tgt[0] + shakeOut.posX * 0.35, tgt[1] + shakeOut.posY * 0.35, tgt[2]);
      const combinedRoll = rollDeg + shakeOut.rollDeg;
      if (Math.abs(combinedRoll) > 0.01) {
        state.camera.rotation.z += (combinedRoll * Math.PI) / 180;
      }
      state.camera.updateProjectionMatrix();

      // Seek-exact node keyframes + additive proceduralMotion + spin + audioReactive + blink + gaze + springFollow
      const clampedAudio = clamp(isFiniteNum(audioLevel) ? audioLevel : 0, 0, 1);
      const clampedOpen = isFiniteNum(audioOpenness) ? clamp(audioOpenness, 0, 1) : undefined;
      const clampedWidth = isFiniteNum(audioWidth) ? clamp(audioWidth, 0, 1) : undefined;
      for (let wi = 0; wi < state.waterTimeUniforms.length; wi++) {
        state.waterTimeUniforms[wi].value = t;
      }
      for (let vi = 0; vi < state.vfxTimeUniforms.length; vi++) {
        state.vfxTimeUniforms[vi].value = t;
      }
      // clothWave time uniforms updated post-camera with zero-alloc frustum culling below
      if (state.skyDomeTimeUniform) {
        state.skyDomeTimeUniform.value = t;
      }
      // Animated lights (pulse / flicker / breathe / siren + independent Batch 7 flicker noise) — zero per-frame alloc
      for (let li = 0; li < state.animatedLights.length; li++) {
        const entry = state.animatedLights[li];
        const baseI = entry.pulse.enabled
          ? evaluateWebgl3dLightPulseIntensity(entry.pulse, entry.baseIntensity, t)
          : entry.baseIntensity;
        const flickMul = entry.flicker.enabled
          ? evaluateWebgl3dLightFlickerMultiplier(entry.flicker, t)
          : 1;
        entry.light.intensity = clamp(baseI * flickMul, 0, 12);
        if (entry.pulse.enabled && (entry.pulse.colorA || entry.pulse.colorB)) {
          const hex = evaluateWebgl3dLightPulseColorHex(entry.pulse, entry.baseColorHex, t);
          entry.scratchColor.set(hex);
          entry.light.color.copy(entry.scratchColor);
        }
      }
      // Additive godRays gentle sway & breathing
      if (state.godRaysRig && state.godRaysRig.driftSpeed > 0.001) {
        const rig = state.godRaysRig;
        const speed = rig.driftSpeed;
        for (let ri = 0; ri < rig.rays.length; ri++) {
          const ray = rig.rays[ri];
          ray.mesh.position.x = ray.baseX + Math.sin(t * speed + ray.phase) * 0.28;
          ray.mesh.rotation.z = ray.baseRotZ + Math.cos(t * speed * 0.8 + ray.phase) * 0.035;
        }
      }
      const kfT = isFiniteNum(sceneProgress)
        ? clamp(sceneProgress, 0, 1)
        : resolvedShotDur !== undefined
          ? clamp(shotLocalSec / resolvedShotDur, 0, 1)
          : 0;
      const effDur = resolvedShotDur ?? 4.5;

      // Pass 1: evaluate keyframes, proceduralMotion, physicsMotion, spin, audioReactive, audioDrive, and blink for every animated node
      evaluateAnimatedMeshesPass1InPlace(
        state,
        t,
        kfT,
        clampedAudio,
        clampedOpen,
        clampedWidth,
        audioDriveEnvelopes,
        effDur,
        shotLocalSec,
      );

      // Batch 5+6: Opt-in animated canvasMaps evaluated post-camera with zero-alloc frustum culling below

      // Pass 1b (zero-alloc): opt-in gazeTarget head/eye tracking
      if (state.hasAnyGazeNode) {
        state.scene.updateMatrixWorld(true);
        for (let i = 0; i < state.animatedMeshes.length; i++) {
          const entry = state.animatedMeshes[i];
          if (entry.isInactiveOverride || !entry.gazeSpec.enabled) continue;
          entry.pivotGroup.getWorldPosition(state.scratchVecA);
          let tx = state.camera.position.x;
          let ty = state.camera.position.y;
          let tz = state.camera.position.z;
          if (entry.gazeSpec.targetMode === 'point') {
            tx = entry.gazeSpec.targetPoint[0];
            ty = entry.gazeSpec.targetPoint[1];
            tz = entry.gazeSpec.targetPoint[2];
          } else if (entry.gazeSpec.targetMode === 'mesh' && entry.gazeTargetGroup) {
            entry.gazeTargetGroup.getWorldPosition(state.scratchVecB);
            tx = state.scratchVecB.x;
            ty = state.scratchVecB.y;
            tz = state.scratchVecB.z;
          }
          const gOut = evaluateGazeRotationOffset(
            entry.gazeSpec,
            state.scratchVecA.x,
            state.scratchVecA.y,
            state.scratchVecA.z,
            tx,
            ty,
            tz,
            entry.evalRot[0],
            entry.evalRot[1],
            entry.gazeScratch,
          );
          entry.evalRot[0] += gOut.pitchAdd;
          entry.evalRot[1] += gOut.yawAdd;
          entry.pivotGroup.rotation.set(entry.evalRot[0], entry.evalRot[1], entry.evalRot[2]);
        }
      }

      // Pass 2: apply seek-deterministic springFollow lag using parent (or self) finite-difference velocity
      const prevLookDt = 0.04;
      const tPrev = Math.max(0, t - prevLookDt);
      const kfTPrev = clamp(kfT - prevLookDt / effDur, 0, 1);
      for (let i = 0; i < state.animatedMeshes.length; i++) {
        const entry = state.animatedMeshes[i];
        if (entry.isInactiveOverride || !entry.springSpec.enabled) continue;
        let drv = entry;
        if (entry.parentMeshIndex >= 0) {
          for (let j = 0; j < state.animatedMeshes.length; j++) {
            if (state.animatedMeshes[j].meshIndex === entry.parentMeshIndex && !state.animatedMeshes[j].isInactiveOverride) {
              drv = state.animatedMeshes[j];
              break;
            }
          }
        }
        let prevPx = drv.basePos[0];
        let prevPy = drv.basePos[1];
        let prevPz = drv.basePos[2];
        let prevRy = drv.baseRot[1];
        if (drv.keyframes.length > 0) {
          const prevKf = evaluateWebgl3dMeshKeyframes(drv.keyframes, kfTPrev, drv.kfBase);
          prevPx = prevKf.posX;
          prevPy = prevKf.posY;
          prevPz = prevKf.posZ;
          prevRy = prevKf.rotY;
        }
        if (drv.motionTracks.length > 0) {
          const prevMot = evaluateWebgl3dProceduralMotion(drv.motionTracks, tPrev);
          prevPx += prevMot.posX;
          prevPy += prevMot.posY;
          prevPz += prevMot.posZ;
          prevRy += prevMot.rotY;
        }
        if (drv.hasSpin) {
          prevRy += drv.spinRad[1] * tPrev;
        }
        const invDt = 1 / prevLookDt;
        const velX = (drv.evalPos[0] - prevPx) * invDt;
        const velY = (drv.evalPos[1] - prevPy) * invDt;
        const velZ = (drv.evalPos[2] - prevPz) * invDt;
        const yawVel = (drv.evalRot[1] - prevRy) * invDt;

        const sp = evaluateSpringFollowResponse(
          entry.springSpec,
          velX,
          velY,
          velZ,
          yawVel,
          t,
          entry.springScratch,
        );
        entry.pivotGroup.position.set(
          entry.evalPos[0] + sp.posX + entry.pivotOffset[0],
          entry.evalPos[1] + sp.posY + entry.pivotOffset[1],
          entry.evalPos[2] + sp.posZ + entry.pivotOffset[2],
        );
        entry.pivotGroup.rotation.set(
          entry.evalRot[0] + sp.rotX,
          entry.evalRot[1] + sp.rotY,
          entry.evalRot[2] + sp.rotZ,
        );
      }

      // Pass 2b: seek-deterministic ground footLock / IK clamping
      if (state.hasAnyFootLockNode) {
        state.scene.updateMatrixWorld(true);
        for (let i = 0; i < state.animatedMeshes.length; i++) {
          const entry = state.animatedMeshes[i];
          if (entry.isInactiveOverride || !entry.footLockSpec.enabled) continue;
          entry.pivotGroup.getWorldPosition(state.scratchVecA);
          const fl = evaluateWebgl3dFootLock(
            entry.footLockSpec,
            state.scratchVecA.y,
            entry.footLockScratch,
          );
          if (!fl.locked) continue;
          if (
            entry.footLockSpec.pelvisFollow &&
            entry.pivotGroup.parent &&
            entry.pivotGroup.parent !== state.scene
          ) {
            entry.pivotGroup.parent.position.y += fl.deltaY;
          } else {
            entry.pivotGroup.position.y += fl.deltaY;
          }
          if (fl.flattenTilt) {
            entry.pivotGroup.rotation.x = 0;
            entry.pivotGroup.rotation.z = 0;
          }
        }
      }

      // Batch 8: Evaluate opt-in Vault `.GLB` customizations (animationClip, hideNodes, post-mixer boneOverrides, audioDrive morphOverrides)
      if (state.glbVaultRigs.length > 0) {
        for (let gi = 0; gi < state.glbVaultRigs.length; gi++) {
          applyGlbCustomizationsAtTime(
            state.glbVaultRigs[gi],
            t,
            kfT,
            effDur,
            audioDriveEnvelopes,
          );
        }
      }

      // Post-animation updates: contactShadow, 3D particles, trail ribbons & smart cameraPreset rig tracking
      const needPostWorld =
        Boolean(state.contactShadowFollowGroup) ||
        Boolean(state.cameraTargetGroup) ||
        state.hasAnyTrailNode ||
        state.particleSystems.some((ps) => Boolean(ps.followGroup));
      if (needPostWorld) {
        state.scene.updateMatrixWorld(true);
      }
      // particles3d updated post-camera with zero-alloc frustum culling below
      if (state.activeClipPlanes.length > 0 || state.shotOverlayClipPlanes.length > 0) {
        const evalOut = state.clipEvalScratch;
        const planeLists = [state.activeClipPlanes, state.shotOverlayClipPlanes];
        for (let li = 0; li < planeLists.length; li++) {
          const list = planeLists[li];
          for (let ci = 0; ci < list.length; ci++) {
            const entry = list[ci];
            if (entry.spec.keyframes.length === 0) continue;
            evaluateWebgl3dClipPlaneInto(entry.spec, kfT, evalOut);
            entry.plane.normal.set(evalOut.nx, evalOut.ny, evalOut.nz);
            entry.plane.constant = evalOut.constant;
            if (entry.helperMesh) {
              entry.helperMesh.position.set(
                -evalOut.nx * evalOut.constant,
                -evalOut.ny * evalOut.constant,
                -evalOut.nz * evalOut.constant,
              );
              state.scratchVecA.set(0, 0, 1);
              state.scratchVecB.set(evalOut.nx, evalOut.ny, evalOut.nz);
              entry.helperMesh.quaternion.setFromUnitVectors(state.scratchVecA, state.scratchVecB);
            }
          }
        }
      }
      if (state.hasAnyTrailNode) {
        for (let i = 0; i < state.animatedMeshes.length; i++) {
          const entry = state.animatedMeshes[i];
          if (entry.isInactiveOverride) continue;
          const th = entry.trailHandle;
          if (!th) continue;
          const segs = th.spec.segments;
          const buf = th.sampleBuffer;
          // Current world anchor delta (in case node is parented)
          entry.pivotGroup.getWorldPosition(state.scratchVecA);
          const anchorDx = state.scratchVecA.x - (entry.evalPos[0] + entry.pivotOffset[0]);
          const anchorDy = state.scratchVecA.y - (entry.evalPos[1] + entry.pivotOffset[1]);
          const anchorDz = state.scratchVecA.z - (entry.evalPos[2] + entry.pivotOffset[2]);
          for (let s = 0; s <= segs; s++) {
            const backSec = (s / segs) * th.spec.lengthSec;
            const ts = Math.max(0, t - backSec);
            const kfsAt = clamp(kfT - backSec / effDur, 0, 1);
            let sx = entry.basePos[0];
            let sy = entry.basePos[1];
            let sz = entry.basePos[2];
            if (entry.keyframes.length > 0) {
              const skf = evaluateWebgl3dMeshKeyframes(entry.keyframes, kfsAt, entry.kfBase, entry.kfScratch);
              sx = skf.posX;
              sy = skf.posY;
              sz = skf.posZ;
            }
            if (entry.motionTracks.length > 0) {
              const smot = evaluateWebgl3dProceduralMotion(entry.motionTracks, ts, entry.motionScratch);
              sx += smot.posX;
              sy += smot.posY;
              sz += smot.posZ;
            }
            const o = s * 3;
            buf[o] = sx + entry.pivotOffset[0] + anchorDx;
            buf[o + 1] = sy + entry.pivotOffset[1] + anchorDy;
            buf[o + 2] = sz + entry.pivotOffset[2] + anchorDz;
          }
          th.updateFromBuffer(segs + 1);
        }
      }
      if (state.contactShadowMesh && state.contactShadowFollowGroup) {
        state.contactShadowFollowGroup.getWorldPosition(state.scratchVecA);
        state.contactShadowMesh.position.x = state.scratchVecA.x + state.contactShadowOffsetX;
        state.contactShadowMesh.position.z = state.scratchVecA.z + state.contactShadowOffsetZ;
      }

      // Pass 3 (Phase 7C zero-alloc): animate shot-local overlay deltaMeshes & animated InstancedMesh batches
      for (let oi = 0; oi < state.shotOverlayAnimatedMeshes.length; oi++) {
        const entry = state.shotOverlayAnimatedMeshes[oi];
        let opX = entry.basePos[0];
        let opY = entry.basePos[1];
        let opZ = entry.basePos[2];
        let orX = entry.baseRot[0];
        let orY = entry.baseRot[1];
        let orZ = entry.baseRot[2];
        let osX = entry.baseScale[0];
        let osY = entry.baseScale[1];
        let osZ = entry.baseScale[2];
        if (entry.keyframes.length > 0) {
          const sampled = evaluateWebgl3dMeshKeyframes(
            entry.keyframes,
            kfT,
            entry.kfBase,
            entry.kfScratch,
          );
          opX = sampled.posX;
          opY = sampled.posY;
          opZ = sampled.posZ;
          orX = sampled.rotX;
          orY = sampled.rotY;
          orZ = sampled.rotZ;
          osX = sampled.scaleX;
          osY = sampled.scaleY;
          osZ = sampled.scaleZ;
          if (entry.colorMaterial) {
            if (entry.hasOpacityKeyframes) entry.colorMaterial.opacity = sampled.opacity;
            if (entry.hasColorKeyframes && entry.scratchColor) {
              entry.scratchColor.set(sampled.color);
              entry.colorMaterial.color.copy(entry.scratchColor);
            }
          }
        }
        if (entry.motionTracks.length > 0) {
          const mot = evaluateWebgl3dProceduralMotion(entry.motionTracks, t, entry.motionScratch);
          opX += mot.posX;
          opY += mot.posY;
          opZ += mot.posZ;
          orX += mot.rotX;
          orY += mot.rotY;
          orZ += mot.rotZ;
          osX = Math.max(0.05, osX + mot.scaleAddX);
          osY = Math.max(0.05, osY + mot.scaleAddY);
          osZ = Math.max(0.05, osZ + mot.scaleAddZ);
        }
        if (entry.hasSpin) {
          orX += entry.spinRad[0] * t;
          orY += entry.spinRad[1] * t;
          orZ += entry.spinRad[2] * t;
        }
        if (entry.physicsMotionSpec.enabled) {
          const pm = evaluatePhysicsMotionInto(
            entry.physicsMotionSpec,
            shotLocalSec,
            effDur,
            entry.basePos[1],
            entry.physicsMotionScratch,
          );
          opX += pm.posX;
          opY += pm.posY;
          opZ += pm.posZ;
          orX += pm.rotX;
          orY += pm.rotY;
          orZ += pm.rotZ;
        }
        entry.pivotGroup.position.set(
          opX + entry.pivotOffset[0],
          opY + entry.pivotOffset[1],
          opZ + entry.pivotOffset[2],
        );
        entry.pivotGroup.rotation.set(orX, orY, orZ);
        entry.pivotGroup.scale.set(osX, osY, osZ);
      }
      if (state.animatedInstancedMeshes.length > 0) {
        updateAnimatedInstancedMeshesInPlace(
          state.animatedInstancedMeshes,
          t,
          kfT,
          state.instMotionScratch,
        );
      }
      let activeReflTargetY = tgt[1];
      const activeCamMode = resolveActiveCameraMode({
        hasCameraKeyframes: config.cameraKeyframes.length > 0,
        hasCameraPath:
          config.cameraPath.enabled &&
          Boolean(state.activeCameraCurve || state.activeStaticCameraPos),
        hasCameraPreset: config.cameraPreset.enabled,
      });
      if (activeCamMode === 'keyframes') {
        const kfPose = evaluateWebgl3dCameraKeyframesInto(
          config.cameraKeyframes,
          kfT,
          config.cameraPos,
          config.cameraTarget,
          config.cameraFov,
          state.cameraPathScratch,
        );
        state.camera.aspect = backing.width / Math.max(1, backing.height);
        if (kfPose.hasFov) {
          state.camera.fov = kfPose.fov;
        }
        state.camera.position.set(
          kfPose.posX + shakeOut.posX,
          kfPose.posY + shakeOut.posY,
          kfPose.posZ + shakeOut.posZ,
        );
        state.camera.lookAt(
          kfPose.targetX + shakeOut.posX * 0.35,
          kfPose.targetY + shakeOut.posY * 0.35,
          kfPose.targetZ,
        );
        const combinedKfRoll = clamp(
          kfPose.rollDeg + rollDeg + shakeOut.rollDeg,
          WEBGL3D_CAMERA_ROLL_MIN,
          WEBGL3D_CAMERA_ROLL_MAX,
        );
        if (Math.abs(combinedKfRoll) > 0.01) {
          state.camera.rotateZ((combinedKfRoll * Math.PI) / 180);
        }
        state.camera.updateProjectionMatrix();
        state.camera.updateMatrixWorld(true);
        activeReflTargetY = kfPose.targetY;
      } else if (
        activeCamMode === 'path' &&
        (state.activeCameraCurve || state.activeStaticCameraPos)
      ) {
        activeReflTargetY = evaluateActiveCameraPathOnStateCamera(
          state,
          config.cameraPath,
          config.cameraPos,
          config.cameraTarget,
          t,
          kfT,
          backing.width / Math.max(1, backing.height),
          shakeOut,
          rollDeg,
        );
      } else if (activeCamMode === 'preset') {
        let baseTx = config.cameraTarget[0];
        let baseTy = config.cameraTarget[1];
        let baseTz = config.cameraTarget[2];
        if (state.cameraTargetGroup) {
          state.cameraTargetGroup.getWorldPosition(state.scratchVecA);
          baseTx = state.scratchVecA.x;
          baseTy = state.scratchVecA.y;
          baseTz = state.scratchVecA.z;
        }
        const pose = evaluateWebgl3dCameraPresetPose(
          config.cameraPreset,
          kfT,
          baseTx,
          baseTy,
          baseTz,
          orbitDeg + shakeOut.yawDeg,
          pitchDeg + shakeOut.pitchDeg,
          rollDeg + shakeOut.rollDeg,
          state.cameraPoseScratch,
        );
        state.camera.aspect = backing.width / Math.max(1, backing.height);
        state.camera.position.set(
          pose.posX + shakeOut.posX,
          pose.posY + shakeOut.posY,
          pose.posZ + shakeOut.posZ,
        );
        state.camera.lookAt(
          pose.targetX + shakeOut.posX * 0.35,
          pose.targetY + shakeOut.posY * 0.35,
          pose.targetZ,
        );
        if (Math.abs(pose.rollDeg) > 0.01) {
          state.camera.rotation.z += (pose.rollDeg * Math.PI) / 180;
        }
        state.camera.updateProjectionMatrix();
        state.camera.updateMatrixWorld(true);
        activeReflTargetY = pose.targetY;
      }

      // Batch 3: Evaluate camera.lookAtMeshId strictly AFTER Pass 2 springFollow & scene.updateMatrixWorld(true) (zero 1-frame lag)
      if (effectiveConfig.cameraLookAtMeshId) {
        const lookGroup = state.meshIdToPivotGroup.get(effectiveConfig.cameraLookAtMeshId);
        if (lookGroup) {
          state.scene.updateMatrixWorld(true);
          lookGroup.getWorldPosition(state.scratchVecA);
          state.camera.lookAt(
            state.scratchVecA.x + shakeOut.posX * 0.35,
            state.scratchVecA.y + shakeOut.posY * 0.35,
            state.scratchVecA.z,
          );
          if (Math.abs(shakeOut.yawDeg) > 0.01) {
            state.camera.rotateY((shakeOut.yawDeg * Math.PI) / 180);
          }
          if (Math.abs(shakeOut.pitchDeg) > 0.01) {
            state.camera.rotateX((shakeOut.pitchDeg * Math.PI) / 180);
          }
          const finalRoll = rollDeg + shakeOut.rollDeg;
          if (Math.abs(finalRoll) > 0.01) {
            state.camera.rotateZ((finalRoll * Math.PI) / 180);
          }
          state.camera.updateProjectionMatrix();
          activeReflTargetY = state.scratchVecA.y;
        }
      }

      // Optional Phase 7C per-mesh distance culling + Batch 6 shadowDistance & zero-alloc THREE.Frustum culling
      state.scene.updateMatrixWorld(true);
      state.camera.updateMatrixWorld(true);
      state.scratchProjScreenMat.multiplyMatrices(
        state.camera.projectionMatrix,
        state.camera.matrixWorldInverse,
      );
      state.scratchFrustum.setFromProjectionMatrix(state.scratchProjScreenMat);

      if (state.cullableNodes.length > 0) {
        evaluateCullDistancesInPlace(state.camera.position, state.cullableNodes, state.scratchVecA);
      }
      if (state.shotOverlayCullableNodes.length > 0) {
        evaluateCullDistancesInPlace(state.camera.position, state.shotOverlayCullableNodes, state.scratchVecA);
      }
      if (effectiveConfig.shadowDistance !== null && state.shadowNodes.length > 0) {
        evaluateShadowDistancesInPlace(
          state.camera.position,
          state.shadowNodes,
          effectiveConfig.shadowDistance * effectiveConfig.shadowDistance,
          state.scratchVecA,
        );
      } else if (state.shadowNodes.length > 0) {
        for (let si = 0; si < state.shadowNodes.length; si++) {
          state.shadowNodes[si].object.castShadow = state.shadowNodes[si].baseCastShadow;
        }
      }

      // Frustum-gated off-screen pause (deterministic elapsed phase preserved on re-entry)
      if (state.shotOverlayClothWaveEntries.length > 0) {
        for (let ci = 0; ci < state.shotOverlayClothWaveEntries.length; ci++) {
          const ce = state.shotOverlayClothWaveEntries[ci];
          if (isObjectInFrustumSafe(ce.object, state.scratchFrustum, state.scratchSphere)) {
            ce.timeUniform.value = t;
          }
        }
      }
      if (state.clothWaveEntries.length > 0) {
        for (let ci = 0; ci < state.clothWaveEntries.length; ci++) {
          const ce = state.clothWaveEntries[ci];
          if (isObjectInFrustumSafe(ce.object, state.scratchFrustum, state.scratchSphere)) {
            ce.timeUniform.value = t;
          }
        }
      } else {
        for (let ci = 0; ci < state.clothTimeUniforms.length; ci++) {
          state.clothTimeUniforms[ci].value = t;
        }
      }
      for (let ami = 0; ami < state.animatedCanvasMaps.length; ami++) {
        const acm = state.animatedCanvasMaps[ami];
        if (
          acm.ownerObject &&
          !isObjectInFrustumSafe(acm.ownerObject as ThreeNS.Object3D, state.scratchFrustum, state.scratchSphere)
        ) {
          continue;
        }
        renderAnimatedCanvasMapAtTime(acm, t, kfT, null, {
          envelopes: audioDriveEnvelopes,
          fallbackVoiceLevel: clampedAudio,
        });
      }
      for (let pi = 0; pi < state.particleSystems.length; pi++) {
        const ps = state.particleSystems[pi];
        if (isObjectInFrustumSafe(ps.points, state.scratchFrustum, state.scratchSphere)) {
          ps.update(t);
        }
      }

      // Optional single planar reflection pass (half-res target)
      if (state.skyDomeMesh) {
        state.skyDomeMesh.visible = !effectiveTransparent && state.activeSkyDomeVisible;
      }
      if (state.reflectionPlane && state.reflectionTarget && state.reflectionCamera) {
        const planeY = config.planarReflection.y;
        state.reflectionPlane.visible = false;
        state.reflectionCamera.copy(state.camera);
        state.reflectionCamera.position.y = planeY * 2 - state.camera.position.y;
        state.reflectionCamera.lookAt(tgt[0], planeY * 2 - activeReflTargetY, tgt[2]);
        if (state.skyDomeMesh && state.skyDomeMesh.visible) {
          state.skyDomeMesh.position.copy(state.reflectionCamera.position);
        }
        state.renderer.setRenderTarget(state.reflectionTarget);
        state.renderer.clear();
        state.renderer.render(state.scene, state.reflectionCamera);
        state.renderer.setRenderTarget(null);
        state.reflectionPlane.visible = true;
      }
      if (state.skyDomeMesh && state.skyDomeMesh.visible) {
        state.skyDomeMesh.position.copy(state.camera.position);
      }

      try {
        applyToneMappingToRenderer(state, effectiveConfig);
        // Live DOF focus tracking strictly AFTER Pass 2 springFollow + scene.updateMatrixWorld(true)
        updateLiveDofFocusDistance(state, effectiveConfig.postProcess.dof.enabled ? effectiveConfig.postProcess.dof.focusMeshId : null);
        // Synchronous render + immediate blit (preserveDrawingBuffer: false safe!)
        state.renderer.setClearColor(new state.THREE.Color(effectiveConfig.backgroundColor), effectiveTransparent ? 0 : 1);
        state.renderer.clear();
        let usedBloomPass = false;
        if (
          !state.envPostProcessDisabled &&
          state.bloomComposer &&
          (!effectiveTransparent || state.bloomComposer.isHdrPipeline)
        ) {
          try {
            if (state.bloomComposer.isHdrPipeline && state.bloomComposer.setToneMapping) {
              const tm = resolveToneMappingParams(effectiveConfig);
              state.bloomComposer.setToneMapping(tm.mode, tm.exposure);
            }
            if (state.bloomComposer.isHdrPipeline && state.bloomComposer.setTime) {
              state.bloomComposer.setTime(t);
            }
            usedBloomPass = state.bloomComposer.render(backing.width, backing.height);
          } catch (bloomErr) {
            recordWebgl3dRuntimeError({ scope: 'render', shotId: shotRec.shotId, itemId: 'bloomComposer', error: bloomErr });
            state.bloomComposer.dispose();
            state.bloomComposer = null;
          }
        }
        if (!usedBloomPass) {
          state.renderer.render(state.scene, state.camera);
        }
        if (!effectiveTransparent) {
          ctx.save();
          ctx.fillStyle = effectiveConfig.backgroundColor;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }
        ctx.drawImage(state.canvas, 0, 0, width, height);
        if (worldAnchorOut && config.worldAnchors.length > 0) {
          state.camera.updateMatrixWorld(true);
          let hasMeshAnchor = false;
          for (let ai = 0; ai < config.worldAnchors.length; ai++) {
            if (config.worldAnchors[ai].meshId) {
              hasMeshAnchor = true;
              break;
            }
          }
          if (hasMeshAnchor) {
            state.scene.updateMatrixWorld(true);
          }
          worldAnchorOut.length = 0;
          for (let ai = 0; ai < config.worldAnchors.length; ai++) {
            const spec = config.worldAnchors[ai];
            let wx = spec.position[0];
            let wy = spec.position[1];
            let wz = spec.position[2];
            if (spec.meshId) {
              const grp = state.meshIdToPivotGroup.get(spec.meshId);
              if (grp) {
                grp.getWorldPosition(state.scratchVecA);
                wx = state.scratchVecA.x + spec.offset[0];
                wy = state.scratchVecA.y + spec.offset[1];
                wz = state.scratchVecA.z + spec.offset[2];
              }
            }
            state.scratchVecA.set(wx, wy, wz);
            state.scratchVecA.project(state.camera);
            const wordOp = resolveWorldAnchorOpacity ? resolveWorldAnchorOpacity(spec) : 1;
            const slot: ProjectedWorldAnchor = {
              id: '',
              label: '',
              sublabel: '',
              x: 0.5,
              y: 0.5,
              ndcZ: 0,
              visible: false,
              opacity: 0,
              clamped: false,
              pinColor: spec.pinColor,
              bgColor: spec.bgColor,
              textColor: spec.textColor,
              leaderLenPx: spec.leaderLenPx,
            };
            projectWorldAnchorNdcToScreenInto(
              state.scratchVecA.x,
              state.scratchVecA.y,
              state.scratchVecA.z,
              spec,
              wordOp,
              slot,
            );
            worldAnchorOut.push(slot);
          }
        }
        return true;
      } catch (renderErr) {
        recordWebgl3dRuntimeError({ scope: 'render', shotId: shotRec.shotId, error: renderErr });
        console.error('[OmniFlow webgl_3d] Frame render error:', renderErr);
        return false;
      }
    },
    false,
  );

  return rendered === true;
}

function syncWebgl3dShotWindowOnState(
  state: SharedWebgl3dState,
  shots: ReadonlyArray<unknown> | undefined,
  activeShotIdx: number,
  opts?: { lazyDispose?: boolean | Webgl3dLazyDisposeSpec },
): { released: boolean; activeGpuSceneCount: number; disposedShotCount: number } {
  if (!Array.isArray(shots) || activeShotIdx < 0) {
    return {
      released: false,
      activeGpuSceneCount: state.scene ? 1 : 0,
      disposedShotCount: state.disposedShotCount,
    };
  }
  const activeShot = shots[activeShotIdx] as {
    shotId?: string;
    webgl3d?: { lazyDispose?: boolean | Webgl3dLazyDisposeSpec; sharedWorld?: unknown; worldId?: unknown };
    scene3d?: { lazyDispose?: boolean | Webgl3dLazyDisposeSpec; sharedWorld?: unknown; worldId?: unknown };
  } | undefined;
  const activeIs3d = isWebgl3dShot(activeShot);
  const activeRawCfg = activeShot?.webgl3d ?? activeShot?.scene3d;
  const rawLazy =
    opts?.lazyDispose !== undefined
      ? opts.lazyDispose
      : activeRawCfg?.lazyDispose;
  const policy = normalizeWebgl3dLazyDispose(rawLazy);
  const nextSharedWorld = activeIs3d
    ? normalizeWebgl3dSharedWorld(activeRawCfg?.sharedWorld ?? activeRawCfg?.worldId)
    : null;
  const sameShotAsMounted = Boolean(
    (activeShot && state.activeMountedShotRef === activeShot) ||
      (activeShot?.shotId &&
        state.activeMountedShotId &&
        activeShot.shotId === state.activeMountedShotId),
  );

  let released = false;
  if (
    shouldReleaseWebgl3dOnShotTransition({
      hasMountedScene: Boolean(state.scene || state.disposables.length > 0),
      activeShotIs3d: activeIs3d,
      lazyDispose: policy,
      activeWorldId: state.activeWorldId,
      nextWorldId: nextSharedWorld?.enabled ? nextSharedWorld.id : '',
      nextWorldReuse: nextSharedWorld?.reuse ?? false,
      sameShotAsMounted,
    })
  ) {
    disposeActiveSceneGraph(state);
    released = true;
  }

  return {
    released,
    activeGpuSceneCount: state.scene ? 1 : 0,
    disposedShotCount: state.disposedShotCount,
  };
}

export function syncWebgl3dShotWindow(
  shots: ReadonlyArray<unknown> | undefined,
  activeShotIdx: number,
  opts?: { lazyDispose?: boolean | Webgl3dLazyDisposeSpec },
): { released: boolean; activeGpuSceneCount: number; disposedShotCount: number } {
  if (!sharedState || !Array.isArray(shots) || activeShotIdx < 0) {
    return {
      released: false,
      activeGpuSceneCount: sharedState?.scene ? 1 : 0,
      disposedShotCount: sharedState?.disposedShotCount ?? 0,
    };
  }
  return syncWebgl3dShotWindowOnState(sharedState, shots, activeShotIdx, opts);
}

export function getWebgl3dGpuWindowStats(): {
  hasRenderer: boolean;
  activeGpuSceneCount: number;
  disposedShotCount: number;
  activeClipPlaneCount: number;
  worldReuseCount: number;
  sceneRebuildCount: number;
  activeWorldId: string;
  animatedInstancedCount: number;
} {
  return {
    hasRenderer: Boolean(sharedState),
    activeGpuSceneCount: sharedState?.scene ? 1 : 0,
    disposedShotCount: sharedState?.disposedShotCount ?? 0,
    activeClipPlaneCount: sharedState?.activeClipPlanes.length ?? 0,
    worldReuseCount: sharedState?.worldReuseCount ?? 0,
    sceneRebuildCount: sharedState?.sceneRebuildCount ?? 0,
    activeWorldId: sharedState?.activeWorldId ?? '',
    animatedInstancedCount: sharedState?.animatedInstancedMeshes.length ?? 0,
  };
}

function evaluateAnimatedMeshesPass1InPlace(
  state: SharedWebgl3dState,
  t: number,
  kfT: number,
  clampedAudio: number,
  clampedOpen: number | undefined,
  clampedWidth: number | undefined,
  audioDriveEnvelopes?: AudioDriveEnvelopes | null,
  shotDurationSec = 4.5,
  shotLocalSec = t,
): void {
  for (let i = 0; i < state.animatedMeshes.length; i++) {
    const entry = state.animatedMeshes[i];
    if (entry.isInactiveOverride) continue;
    let pX = entry.basePos[0];
    let pY = entry.basePos[1];
    let pZ = entry.basePos[2];
    let rX = entry.baseRot[0];
    let rY = entry.baseRot[1];
    let rZ = entry.baseRot[2];
    let sX = entry.baseScale[0];
    let sY = entry.baseScale[1];
    let sZ = entry.baseScale[2];

    if (entry.keyframes.length > 0) {
      const sampled = evaluateWebgl3dMeshKeyframes(
        entry.keyframes,
        kfT,
        entry.kfBase,
        entry.kfScratch,
      );
      pX = sampled.posX;
      pY = sampled.posY;
      pZ = sampled.posZ;
      rX = sampled.rotX;
      rY = sampled.rotY;
      rZ = sampled.rotZ;
      sX = sampled.scaleX;
      sY = sampled.scaleY;
      sZ = sampled.scaleZ;
      if (entry.colorMaterial) {
        if (entry.hasOpacityKeyframes) {
          entry.colorMaterial.opacity = sampled.opacity;
        }
        if (entry.hasColorKeyframes && entry.scratchColor) {
          entry.scratchColor.set(sampled.color);
          entry.colorMaterial.color.copy(entry.scratchColor);
        }
      }
    }
    if (entry.motionTracks.length > 0) {
      const mot = evaluateWebgl3dProceduralMotion(entry.motionTracks, t, entry.motionScratch);
      pX += mot.posX;
      pY += mot.posY;
      pZ += mot.posZ;
      rX += mot.rotX;
      rY += mot.rotY;
      rZ += mot.rotZ;
      sX = Math.max(0.05, sX + mot.scaleAddX);
      sY = Math.max(0.05, sY + mot.scaleAddY);
      sZ = Math.max(0.05, sZ + mot.scaleAddZ);
    }
    if (entry.hasSpin) {
      rX += entry.spinRad[0] * t;
      rY += entry.spinRad[1] * t;
      rZ += entry.spinRad[2] * t;
    }
    if (entry.physicsMotionSpec.enabled) {
      const pm = evaluatePhysicsMotionInto(
        entry.physicsMotionSpec,
        shotLocalSec,
        shotDurationSec,
        entry.basePos[1],
        entry.physicsMotionScratch,
      );
      pX += pm.posX;
      pY += pm.posY;
      pZ += pm.posZ;
      rX += pm.rotX;
      rY += pm.rotY;
      rZ += pm.rotZ;
    }
    if (entry.audioTracks.length > 0) {
      const ar = evaluateWebgl3dAudioReactive(
        entry.audioTracks,
        clampedAudio,
        entry.baseEmissiveIntensity,
        entry.audioScratch,
        clampedOpen,
        clampedWidth,
      );
      pY += ar.posYAdd;
      rX += ar.rotXAdd;
      sX *= ar.scaleXMul;
      sY *= ar.scaleYMul;
      sZ *= ar.scaleZMul;
      if (ar.emissiveIntensity !== null && entry.colorMaterial) {
        entry.colorMaterial.emissiveIntensity = ar.emissiveIntensity;
      }
    }
    if (entry.audioDriveTracks.length > 0) {
      const ad = evaluateAudioDriveTracksInto(
        entry.audioDriveTracks,
        audioDriveEnvelopes,
        t,
        entry.audioDriveScratch,
        clampedAudio,
      );
      sX = Math.max(0.02, sX * ad.scaleMulX);
      sY = Math.max(0.02, sY * ad.scaleMulY);
      sZ = Math.max(0.02, sZ * ad.scaleMulZ);
      if (entry.colorMaterial) {
        if (ad.hasOpacity) {
          entry.colorMaterial.opacity = ad.opacity;
          if (ad.opacity < 0.999 && !entry.colorMaterial.transparent) {
            entry.colorMaterial.transparent = true;
          }
        }
        if (ad.hasEmissive && 'emissiveIntensity' in entry.colorMaterial) {
          entry.colorMaterial.emissiveIntensity = ad.emissiveIntensity;
        }
      }
    }
    if (entry.blinkSpec.enabled) {
      sY *= evaluateWebgl3dBlinkScaleY(entry.blinkSpec, t);
    }
    if (entry.expressionTrack && entry.expressionRole) {
      const ex = evaluateWebgl3dExpressionDelta(
        entry.expressionTrack,
        entry.expressionRole,
        kfT,
        entry.expressionScratch,
        entry.expressionMeshId,
      );
      pX += ex.posXAdd;
      pY += ex.posYAdd;
      rX += ex.rotXRadAdd;
      rY += ex.rotYRadAdd;
      rZ += ex.rotZRadAdd;
      sX = Math.max(0.04, sX * ex.scaleXMul);
      sY = Math.max(0.04, sY * ex.scaleYMul);
      sZ = Math.max(0.04, sZ * ex.scaleZMul);
      if (entry.colorMaterial) {
        if (Math.abs(ex.emissiveAdd) > 0.001 && 'emissiveIntensity' in entry.colorMaterial) {
          entry.colorMaterial.emissiveIntensity = Math.max(
            0,
            entry.baseEmissiveIntensity + ex.emissiveAdd,
          );
        }
        if (ex.opacityOverride !== null) {
          entry.colorMaterial.opacity = ex.opacityOverride;
          if (ex.opacityOverride < 0.999 && !entry.colorMaterial.transparent) {
            entry.colorMaterial.transparent = true;
          }
        }
      }
    }
    entry.evalPos[0] = pX;
    entry.evalPos[1] = pY;
    entry.evalPos[2] = pZ;
    entry.evalRot[0] = rX;
    entry.evalRot[1] = rY;
    entry.evalRot[2] = rZ;

    entry.pivotGroup.position.set(
      pX + entry.pivotOffset[0],
      pY + entry.pivotOffset[1],
      pZ + entry.pivotOffset[2],
    );
    entry.pivotGroup.rotation.set(rX, rY, rZ);
    entry.pivotGroup.scale.set(sX, sY, sZ);
  }
}

/**
 * Headless Node-safe lifecycle harness exercising real `rebuildScene`, `applyShotOverlayToState`,
 * `syncWebgl3dShotWindowOnState`, and `disposeActiveSceneGraph` with real Three.js scene graphs.
 */
export function createHeadlessWebgl3dLifecycleHarnessForTest(
  THREE: typeof ThreeNS,
  opts?: {
    mergeGeometriesFn?:
      | ((geometries: ThreeNS.BufferGeometry[], useGroups?: boolean) => ThreeNS.BufferGeometry | null)
      | null;
    postFxAddons?: PostFxAddonConstructors | null;
    supportsHalfFloat?: boolean;
    isSoftwareGl?: boolean;
  },
) {
  const noopFn = () => {};
  const mockRenderer = {
    setSize: noopFn,
    setClearColor: noopFn,
    render: noopFn,
    clear: noopFn,
    dispose: noopFn,
    renderLists: { dispose: noopFn },
    shadowMap: { enabled: false, type: THREE.PCFSoftShadowMap },
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1.05,
    clippingPlanes: [] as ThreeNS.Plane[],
    localClippingEnabled: false,
    capabilities: { getMaxAnisotropy: () => 4 },
  } as unknown as ThreeNS.WebGLRenderer;

  const state: SharedWebgl3dState = {
    THREE,
    renderer: mockRenderer,
    canvas: { width: 540, height: 960, removeEventListener: noopFn } as unknown as HTMLCanvasElement,
    isSoftwareGl: opts?.isSoftwareGl ?? true,
    supportsHalfFloatPostFx: opts?.supportsHalfFloat ?? false,
    contextLost: false,
    scene: null,
    camera: null,
    envTexture: null,
    envRenderTarget: null,
    skyDomeMesh: null,
    skyDomeTimeUniform: null,
    reflectionTarget: null,
    reflectionCamera: null,
    reflectionPlane: null,
    contactShadowMesh: null,
    contactShadowFollowGroup: null,
    contactShadowOffsetX: 0,
    contactShadowOffsetZ: 0,
    godRaysRig: null,
    bloomComposer: null,
    particleSystems: [],
    hasAnyTrailNode: false,
    hasAnyFootLockNode: false,
    cameraTargetGroup: null,
    meshIdToPivotGroup: new Map<string, ThreeNS.Group>(),
    baseMeshRecords: new Map<string, BaseSceneMeshRecord>(),
    activeCameraCurve: null,
    activeLookAtCurve: null,
    activeStaticCameraPos: null,
    activeStaticLookAtPoint: null,
    cameraPathScratch: {
      posX: 0,
      posY: 0,
      posZ: 0,
      targetX: 0,
      targetY: 0,
      targetZ: 0,
      rollDeg: 0,
      fov: 45,
      hasFov: false,
    },
    cameraPoseScratch: { posX: 0, posY: 0, posZ: 0, targetX: 0, targetY: 0, targetZ: 0, rollDeg: 0 },
    cameraShakeScratch: { posX: 0, posY: 0, posZ: 0, pitchDeg: 0, yawDeg: 0, rollDeg: 0 },
    cameraImpulseScratch: { posX: 0, posY: 0, posZ: 0, pitchDeg: 0, yawDeg: 0, rollDeg: 0 },
    cameraDriftScratch: { posX: 0, posY: 0, posZ: 0 },
    activeTerrain: null,
    activeWorldBackgroundColor: '',
    activeSceneKey: '',
    activeWorldId: '',
    activeWorldKey: '',
    activeMountedShotId: '',
    activeMountedShotRef: null,
    activeShotOverlayKey: '',
    worldReuseCount: 0,
    sceneRebuildCount: 0,
    mergedBatchCount: 0,
    activeDrawCallCount: 0,
    mergeGeometriesOverride: opts?.mergeGeometriesFn,
    postFxAddonsOverride: opts?.postFxAddons,
    animatedMeshes: [],
    animatedInstancedMeshes: [],
    instMotionScratch: createInstanceMotionScratch(THREE),
    cullableNodes: [],
    shotOverlayGroup: null,
    shotOverlayDisposables: [],
    shotOverlayAnimatedMeshes: [],
    shotOverlayCullableNodes: [],
    shotOverlayRegisteredIds: [],
    shotOverlayClipPlanes: [],
    baseLights: [],
    materialMap: new Map<string, ThreeNS.Material>(),
    materialSpecMap: new Map<string, Webgl3dMaterialSpec>(),
    allowShadowsThisScene: false,
    animatedLights: [],
    hasAnyGazeNode: false,
    scratchVecA: new THREE.Vector3(),
    scratchVecB: new THREE.Vector3(),
    scratchVecC: new THREE.Vector3(),
    scratchVecD: new THREE.Vector3(),
    waterTimeUniforms: [],
    clothTimeUniforms: [],
    vfxTimeUniforms: [],
    clothWaveEntries: [],
    shotOverlayClothWaveEntries: [],
    animatedCanvasMaps: [],
    shadowNodes: [],
    scratchFrustum: new THREE.Frustum(),
    scratchProjScreenMat: new THREE.Matrix4(),
    scratchSphere: new THREE.Sphere(),
    baseBackgroundColor: '',
    baseBackgroundObj: null,
    baseFogState: null,
    baseSkyDomeVisible: false,
    activeSkyDomeVisible: false,
    baseSkyDomeUniforms: null,
    envPostProcessDisabled: false,
    activeClipPlanes: [],
    clipEvalScratch: { nx: 0, ny: 1, nz: 0, constant: 0 },
    glbVaultRigs: [],
    disposedShotCount: 0,
    disposables: [],
    handleContextLost: noopFn,
    handleContextRestored: noopFn,
  };

  return {
    state,
    stepShot: (shot: unknown, width = 1080, height = 1920, transparentOverride = false) =>
      syncShotSceneOrSharedWorldState(state, shot, width, height, transparentOverride),
    tickFrame: (globalSec = 0, sceneProgress = 0, durationSec?: number, localSec?: number) => {
      const effDur = isFiniteNum(durationSec) && durationSec > 0 ? durationSec : 4.5;
      const shotLocalSec = isFiniteNum(localSec)
        ? Math.max(0, localSec)
        : isFiniteNum(durationSec) && durationSec > 0 && isFiniteNum(sceneProgress)
          ? clamp(sceneProgress, 0, 1) * durationSec
          : globalSec;
      evaluateAnimatedMeshesPass1InPlace(
        state,
        globalSec,
        sceneProgress,
        0,
        undefined,
        undefined,
        undefined,
        effDur,
        shotLocalSec,
      );
      if (state.scene && state.camera && (state.cullableNodes.length > 0 || state.shotOverlayCullableNodes.length > 0)) {
        state.scene.updateMatrixWorld(true);
        if (state.cullableNodes.length > 0) {
          evaluateCullDistancesInPlace(state.camera.position, state.cullableNodes, state.scratchVecA);
        }
        if (state.shotOverlayCullableNodes.length > 0) {
          evaluateCullDistancesInPlace(state.camera.position, state.shotOverlayCullableNodes, state.scratchVecA);
        }
      }
    },
    syncWindow: (
      shots: ReadonlyArray<unknown>,
      activeShotIdx: number,
      syncOpts?: { lazyDispose?: boolean | Webgl3dLazyDisposeSpec },
    ) => syncWebgl3dShotWindowOnState(state, shots, activeShotIdx, syncOpts),
    updateDofFocus: (focusMeshId: string | null) => updateLiveDofFocusDistance(state, focusMeshId),
    applyPostSpringLookAtAndDof: (
      lookAtMeshId: string | null,
      focusMeshId: string | null,
    ) => {
      if (!state.scene || !state.camera) return { lookAtY: null as number | null, focusDist: null as number | null };
      state.scene.updateMatrixWorld(true);
      let lookAtY: number | null = null;
      if (lookAtMeshId) {
        const lg = state.meshIdToPivotGroup.get(lookAtMeshId);
        if (lg) {
          lg.getWorldPosition(state.scratchVecA);
          state.camera.lookAt(state.scratchVecA.x, state.scratchVecA.y, state.scratchVecA.z);
          lookAtY = state.scratchVecA.y;
        }
      }
      const focusDist = updateLiveDofFocusDistance(state, focusMeshId);
      return { lookAtY, focusDist };
    },
    evaluateCameraPathFrame: (
      globalSec = 0,
      sceneProgress = 0,
      width = 1080,
      height = 1920,
      shotOverride?: unknown,
    ) => {
      if (!state.camera) return null;
      const src = shotOverride ?? state.activeMountedShotRef ?? undefined;
      const srcObj = src && typeof src === 'object' ? (src as { webgl3d?: unknown; scene3d?: unknown }) : null;
      const rawCfg = srcObj ? (srcObj.webgl3d ?? srcObj.scene3d ?? src) : src;
      const cfg = normalizeWebgl3dConfig(rawCfg, { isSoftwareGl: state.isSoftwareGl });
      const zeroShake: Webgl3dCameraShakeOut = {
        posX: 0,
        posY: 0,
        posZ: 0,
        pitchDeg: 0,
        yawDeg: 0,
        rollDeg: 0,
      };
      const targetY = evaluateActiveCameraPathOnStateCamera(
        state,
        cfg.cameraPath,
        cfg.cameraPos,
        cfg.cameraTarget,
        globalSec,
        clamp(sceneProgress, 0, 1),
        width / Math.max(1, height),
        zeroShake,
        0,
      );
      return {
        camera: state.camera,
        targetY,
      };
    },
    disposeWorld: () => disposeActiveSceneGraph(state),
    getStats: () => ({
      activeGpuSceneCount: state.scene ? 1 : 0,
      disposedShotCount: state.disposedShotCount,
      worldReuseCount: state.worldReuseCount,
      sceneRebuildCount: state.sceneRebuildCount,
      activeWorldId: state.activeWorldId,
      mountedMeshCount: state.meshIdToPivotGroup.size,
      activeClipPlaneCount: state.activeClipPlanes.length + state.shotOverlayClipPlanes.length,
      mergedBatchCount: state.mergedBatchCount,
      activeDrawCallCount: state.activeDrawCallCount,
      animatedInstancedCount: state.animatedInstancedMeshes.length,
      skyDomeEnabled: Boolean(state.skyDomeMesh),
      skyDomeVisible: Boolean(state.skyDomeMesh?.visible),
      envPostProcessDisabled: state.envPostProcessDisabled,
      activeBackgroundColor: state.activeWorldBackgroundColor,
      activeFogDensity:
        state.scene?.fog instanceof THREE.FogExp2 ? state.scene.fog.density : null,
      activeFogColor:
        state.scene?.fog instanceof THREE.FogExp2
          ? `#${state.scene.fog.color.getHexString().toUpperCase()}`
          : null,
      bloomComposerMounted: Boolean(state.bloomComposer),
      isHdrPostFx: Boolean(state.bloomComposer?.isHdrPipeline),
      hasDepthTexture: Boolean(state.bloomComposer?.hasDepthTexture),
    }),
  };
}

/**
 * Releases all Three.js geometries, materials, textures, render targets, and shared WebGLRenderer.
 * Call after export finishes or when tearing down a `webgl_3d` session.
 */
export function disposeWebgl3dAddon(): void {
  if (!sharedState) return;
  const state = sharedState;
  sharedState = null;
  disposeActiveSceneGraph(state);
  try {
    state.canvas.removeEventListener('webglcontextlost', state.handleContextLost, false);
    state.canvas.removeEventListener('webglcontextrestored', state.handleContextRestored, false);
    state.renderer.dispose();
  } catch {
    // Safe cleanup on already-lost contexts.
  }
}
