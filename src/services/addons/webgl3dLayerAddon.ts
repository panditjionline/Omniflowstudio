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
  normalizeWebgl3dCanvasMap,
  renderCanvasMapToContext,
  WEBGL3D_MAX_CANVAS_MAPS,
  WEBGL3D_MAX_CANVAS_TEX_SIZE,
  WEBGL3D_MIN_CANVAS_TEX_SIZE,
  type NormalizedWebgl3dCanvasMap,
  type Webgl3dCanvasMapSpec,
} from './webgl3d/proceduralCanvasTexture';
import {
  getAtlasSlotTransform,
  isMeshEligibleForStaticMerge,
  normalizeGeometryAttributesForMerge,
  normalizeWebgl3dInstances,
  WEBGL3D_ATLAS_CANVAS_SIZE,
  WEBGL3D_ATLAS_TILE_SIZE,
  WEBGL3D_MAX_INSTANCED_MESHES,
  WEBGL3D_MAX_MERGE_GROUP_SIZE,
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
  evaluateWebgl3dCameraPresetPose,
  evaluateWebgl3dLightPulseColorHex,
  evaluateWebgl3dLightPulseIntensity,
  isValidWebgl3dCameraPresetId,
  normalizeWebgl3dCameraPreset,
  normalizeWebgl3dContactShadow,
  normalizeWebgl3dEmissiveRim,
  normalizeWebgl3dEnvironment,
  normalizeWebgl3dGodRays,
  normalizeWebgl3dLightPulse,
  resolveWebgl3dMoodPreset,
  WEBGL3D_CAMERA_PRESET_IDS,
  WEBGL3D_LIGHT_PULSE_MODES,
  WEBGL3D_MAX_EMISSIVE_RIMS,
  WEBGL3D_MAX_GOD_RAYS,
  WEBGL3D_MOOD_IDS,
  WEBGL3D_MOOD_PRESETS,
  type NormalizedWebgl3dCameraPreset,
  type NormalizedWebgl3dContactShadow,
  type NormalizedWebgl3dEmissiveRim,
  type NormalizedWebgl3dEnvironment,
  type NormalizedWebgl3dGodRays,
  type NormalizedWebgl3dLightPulse,
  type Webgl3dCameraPoseOut,
  type Webgl3dCameraPresetId,
  type Webgl3dCameraPresetSpec,
  type Webgl3dContactShadowSpec,
  type Webgl3dEmissiveRimSpec,
  type Webgl3dEnvironmentSpec,
  type Webgl3dGodRaysSpec,
  type Webgl3dLightPulseMode,
  type Webgl3dLightPulseSpec,
  type Webgl3dMoodId,
  type Webgl3dMoodPresetDefinition,
} from './webgl3d/cinematicPresets';
import {
  attachEmissiveRimToMaterial,
  buildContactShadowMesh,
  buildGodRaysRig,
  buildRoomEnvironmentTarget,
  type GodRaysRigHandle,
} from './webgl3d/cinematicLightingHelper';
import {
  applyWebgl3dLodSegmentScale,
  evaluateWebgl3dCameraShake,
  isValidWebgl3dQualityMode,
  isValidWebgl3dShakePreset,
  normalizeWebgl3dBloom,
  normalizeWebgl3dCameraShake,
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
  type NormalizedWebgl3dQualityProfile,
  type Webgl3dBloomSpec,
  type Webgl3dCameraShakeOut,
  type Webgl3dCameraShakeSpec,
  type Webgl3dDepthMode,
  type Webgl3dLayerOrder,
  type Webgl3dQualityMode,
  type Webgl3dQualitySpec,
  type Webgl3dShakePreset,
} from './webgl3d/phase3QualityAndFx';
import {
  resolveWithOverrides,
} from './webgl3d/overrideResolver';
import {
  buildBloomGlowSprite,
  buildSelectiveBloomComposer,
  buildSharedBloomGlowTexture,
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
  type Webgl3dParticlePreset,
  type Webgl3dParticleSystemSpec,
  type Webgl3dTrailRibbonSpec,
} from './webgl3d/phase4FxAndRig';
import {
  buildParticleSystemHandle,
  buildSharedParticleDotTexture,
  buildTrailRibbonHandle,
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
  normalizeWebgl3dContactShadow,
  normalizeWebgl3dGodRays,
  normalizeWebgl3dEnvironment,
  normalizeWebgl3dEmissiveRim,
  normalizeWebgl3dCameraPreset,
  evaluateWebgl3dCameraPresetPose,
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
  type Webgl3dParticlePreset,
  type Webgl3dParticleSystemSpec,
  type Webgl3dTrailRibbonSpec,
};

export const WEBGL3D_MAX_RESOLUTION_SCALE = 0.75;
export const WEBGL3D_MIN_RESOLUTION_SCALE = 0.4;
export const WEBGL3D_MAX_MESHES = 64;
export const WEBGL3D_MAX_LIGHTS = 6;
export const WEBGL3D_MAX_MATERIALS = 24;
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
  bloom?: boolean | Webgl3dBloomSpec;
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
  geometry?: 'box' | 'sphere' | 'plane' | 'cylinder' | 'cone' | 'torus' | 'icosahedron' | 'capsule' | 'lathe' | 'extrude' | 'tube';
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
  blink?: boolean | Webgl3dBlinkSpec;
  clothWave?: boolean | Webgl3dClothWaveSpec;
  gazeTarget?: string | [number, number, number] | Webgl3dVec3 | Webgl3dGazeTargetSpec | boolean;
  maxYawDeg?: number;
  maxPitchDeg?: number;
  fog?: boolean;
  emissiveRim?: boolean | Webgl3dEmissiveRimSpec;
  bloom?: boolean | Webgl3dBloomSpec;
  trail?: boolean | Webgl3dTrailRibbonSpec;
  footLock?: boolean | Webgl3dFootLockSpec;
  expressionRole?: Webgl3dExpressionRole | string;
  expressionTrack?: Webgl3dExpressionTrackSpec | Webgl3dExpressionKey[];
  keyframes?: Webgl3dMeshKeyframe[];
  instances?: Webgl3dInstancesInput;
  mergeGroup?: string;
  radiusStart?: number;
  radiusEnd?: number;
  radiusProfile?: Webgl3dTubeRadiusStopInput[];
  clipPlane?: boolean | Webgl3dClipPlaneSpec;
  clipPlanes?: Array<boolean | Webgl3dClipPlaneSpec>;
  clipExempt?: boolean;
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
}

export interface Webgl3dPlanarReflectionSpec {
  enabled?: boolean;
  y?: number;
  width?: number;
  depth?: number;
  opacity?: number;
  tintColor?: string;
}

export interface Webgl3dSceneConfig {
  resolutionScale?: number;
  quality?: Webgl3dQualityMode | string | Webgl3dQualitySpec;
  mood?: Webgl3dMoodId | string;
  backgroundColor?: string;
  transparent?: boolean;
  layerOrder?: Webgl3dLayerOrder | string;
  depthMode?: Webgl3dDepthMode | string;
  bloom?: boolean | Webgl3dBloomSpec;
  camera?: {
    fov?: number;
    position?: Webgl3dVec3 | [number, number, number];
    target?: Webgl3dVec3 | [number, number, number];
    preset?: Webgl3dCameraPresetId | string;
    targetMeshId?: string;
    shake?: boolean | string | Webgl3dCameraShakeSpec;
  };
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
      };
  hdriSky?:
    | boolean
    | string
    | {
        enabled?: boolean;
        topColor?: string;
        horizonColor?: string;
        bottomColor?: string;
        exposure?: number;
        envIntensity?: number;
      };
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
  materials?: Webgl3dMaterialSpec[];
  lights?: Webgl3dLightSpec[];
  meshes?: Webgl3dMeshSpec[];
}

export interface NormalizedWebgl3dConfig {
  resolutionScale: number;
  quality: NormalizedWebgl3dQualityProfile;
  moodId: Webgl3dMoodId | null;
  backgroundColor: string;
  transparent: boolean;
  hybridSandwich: NormalizedWebgl3dHybridSandwich;
  bloom: NormalizedWebgl3dBloom;
  particles: NormalizedWebgl3dParticleSystem[];
  expressionTrack: NormalizedWebgl3dExpressionTrack;
  cameraFov: number;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  cameraPreset: NormalizedWebgl3dCameraPreset;
  cameraShake: NormalizedWebgl3dCameraShake;
  fogEnabled: boolean;
  fogColor: string;
  fogDensity: number;
  fogNear: number;
  fogMax: number;
  skyEnabled: boolean;
  skyTopColor: string;
  skyHorizonColor: string;
  skyBottomColor: string;
  skyExposure: number;
  hasExplicitSkyExposure: boolean;
  skyEnvIntensity: number | null;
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
export function normalizeWebgl3dConfig(raw: unknown): NormalizedWebgl3dConfig {
  const cfg = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Webgl3dSceneConfig) : {};
  const mood = resolveWebgl3dMoodPreset(cfg.mood);

  const quality = normalizeWebgl3dQuality(cfg.quality);
  const resCap = quality.enabled ? quality.resolutionScaleCap : WEBGL3D_MAX_RESOLUTION_SCALE;
  const resolutionScale = clamp(
    isFiniteNum(cfg.resolutionScale) ? cfg.resolutionScale : resCap,
    WEBGL3D_MIN_RESOLUTION_SCALE,
    resCap,
  );
  const hybridSandwich = resolveWebgl3dHybridSandwich({ webgl3d: cfg });
  const bgExplicit = typeof cfg.backgroundColor === 'string' && HEX_6_RE.test(cfg.backgroundColor.trim());
  const backgroundColor = sanitizeHex(cfg.backgroundColor, mood ? mood.backgroundColor : '#0B1120');
  const transparent = cfg.transparent === true || hybridSandwich.forceTransparent3d;
  const bloom = normalizeWebgl3dBloom(cfg.bloom);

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
  const defaultFov = cameraPreset.enabled && cameraPreset.fov !== null ? cameraPreset.fov : 45;
  const cameraFov = clamp(isFiniteNum(cfg.camera?.fov) ? cfg.camera!.fov! : defaultFov, 18, 95);
  const cameraPos = toVec3Tuple(cfg.camera?.position, [0, 2.4, 7.5]);
  const cameraTarget = toVec3Tuple(cfg.camera?.target, [0, 0.4, 0]);

  const effectiveFogInput = resolveWithOverrides(
    mood?.volumetricFog as Record<string, any> | undefined,
    cfg.volumetricFog as boolean | Record<string, any> | undefined,
    { colorKeys: ['color'], numericKeys: ['density', 'near', 'maxFog'] },
  );
  const fogObj = effectiveFogInput && typeof effectiveFogInput === 'object' ? effectiveFogInput : null;
  const fogEnabled =
    effectiveFogInput === true || (Boolean(fogObj) && fogObj!.enabled !== false);
  const fogColor = sanitizeHex(fogObj?.color, backgroundColor);
  const fogDensity = clamp(isFiniteNum(fogObj?.density) ? fogObj!.density! : 0.045, 0.002, 0.25);
  const fogNear = clamp(isFiniteNum(fogObj?.near) ? fogObj!.near! : 0, 0, 80);
  const fogMax = clamp(isFiniteNum(fogObj?.maxFog) ? fogObj!.maxFog! : 1, 0.02, 1);

  const effectiveSkyInput =
    typeof cfg.hdriSky === 'string'
      ? cfg.hdriSky
      : resolveWithOverrides(
          mood?.hdriSky as Record<string, any> | undefined,
          cfg.hdriSky as boolean | Record<string, any> | undefined,
          { colorKeys: ['topColor', 'horizonColor', 'bottomColor'], numericKeys: ['exposure', 'envIntensity'] },
        );
  const skyObj = effectiveSkyInput && typeof effectiveSkyInput === 'object' ? effectiveSkyInput : null;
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

  const materials = Array.isArray(cfg.materials) ? cfg.materials.slice(0, WEBGL3D_MAX_MATERIALS) : [];
  const hasExplicitLights = Array.isArray(cfg.lights);
  const lights = hasExplicitLights
    ? cfg.lights!.slice(0, WEBGL3D_MAX_LIGHTS)
    : mood
      ? mood.lights.slice(0, WEBGL3D_MAX_LIGHTS)
      : [];
  const meshes = Array.isArray(cfg.meshes) ? cfg.meshes.slice(0, WEBGL3D_MAX_MESHES) : [];

  const particles = normalizeWebgl3dParticleSystems(
    cfg.particles !== undefined ? cfg.particles : cfg.particles3d,
  );
  const expressionTrack = normalizeWebgl3dExpressionTrack(cfg.expressionTrack);
  const clipPlanes = normalizeWebgl3dClipPlanes(
    cfg.clipPlane,
    cfg.clipPlanes,
    WEBGL3D_MAX_SCENE_CLIP_PLANES,
  );
  const lazyDispose = normalizeWebgl3dLazyDispose(cfg.lazyDispose);

  return {
    resolutionScale,
    quality,
    moodId: mood ? mood.id : null,
    backgroundColor,
    transparent,
    hybridSandwich,
    bloom,
    particles,
    expressionTrack,
    cameraFov,
    cameraPos,
    cameraTarget,
    cameraPreset,
    cameraShake,
    fogEnabled,
    fogColor,
    fogDensity,
    fogNear,
    fogMax,
    skyEnabled,
    skyTopColor,
    skyHorizonColor,
    skyBottomColor,
    skyExposure,
    hasExplicitSkyExposure: hasExplicitSkyExposure || Boolean(mood),
    skyEnvIntensity,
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
export function resolveWebgl3dShadowLightIndex(
  lightSpecs: ReadonlyArray<Webgl3dLightSpec>,
): number {
  let explicitIdx = -1;
  let explicitBestIntensity = -1;
  let autoDirIdx = -1;
  let autoDirBestIntensity = -1;

  for (let i = 0; i < lightSpecs.length; i++) {
    const ls = lightSpecs[i];
    if (!ls || typeof ls !== 'object') continue;
    const rawType = typeof ls.type === 'string' ? ls.type.trim().toLowerCase() : 'directional';
    if (rawType === 'ambient' || rawType === 'hemisphere') continue;
    const intensity = clamp(isFiniteNum(ls.intensity) ? ls.intensity : 1, 0, 12);
    if (intensity <= 0) continue;

    if (ls.castShadow === true) {
      if (intensity > explicitBestIntensity) {
        explicitBestIntensity = intensity;
        explicitIdx = i;
      }
      continue;
    }

    if (ls.castShadow === false) continue;

    const isDirectional = rawType !== 'point' && rawType !== 'spot';
    if (isDirectional && intensity > autoDirBestIntensity) {
      autoDirBestIntensity = intensity;
      autoDirIdx = i;
    }
  }

  return explicitIdx >= 0 ? explicitIdx : autoDirIdx;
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
 * Computes mobile-capped internal WebGL backing dimensions (<= 0.75x target frame).
 */
export function computeWebgl3dBackingSize(
  width: number,
  height: number,
  resolutionScale = WEBGL3D_MAX_RESOLUTION_SCALE,
): { width: number; height: number; scale: number } {
  const scale = clamp(
    isFiniteNum(resolutionScale) ? resolutionScale : WEBGL3D_MAX_RESOLUTION_SCALE,
    WEBGL3D_MIN_RESOLUTION_SCALE,
    WEBGL3D_MAX_RESOLUTION_SCALE,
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
}

interface AnimatedWebgl3dLight {
  light: ThreeNS.Light;
  baseIntensity: number;
  baseColorHex: string;
  pulse: NormalizedWebgl3dLightPulse;
  scratchColor: ThreeNS.Color;
}

interface SharedWebgl3dState {
  THREE: typeof ThreeNS;
  renderer: ThreeNS.WebGLRenderer;
  canvas: HTMLCanvasElement;
  isSoftwareGl: boolean;
  contextLost: boolean;
  scene: ThreeNS.Scene | null;
  camera: ThreeNS.PerspectiveCamera | null;
  envTexture: ThreeNS.Texture | null;
  envRenderTarget: ThreeNS.WebGLRenderTarget | null;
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
  cameraPoseScratch: Webgl3dCameraPoseOut;
  cameraShakeScratch: Webgl3dCameraShakeOut;
  activeSceneKey: string;
  animatedMeshes: AnimatedWebgl3dNode[];
  animatedLights: AnimatedWebgl3dLight[];
  hasAnyGazeNode: boolean;
  scratchVecA: ThreeNS.Vector3;
  scratchVecB: ThreeNS.Vector3;
  waterTimeUniforms: Array<{ value: number }>;
  clothTimeUniforms: Array<{ value: number }>;
  activeClipPlanes: Array<{
    spec: NormalizedWebgl3dClipPlane;
    plane: ThreeNS.Plane;
    helperMesh: ThreeNS.Mesh | null;
  }>;
  clipEvalScratch: Webgl3dClipPlaneEvalOut;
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
            const [ecMod, rpMod, ubMod] = await Promise.all([
              import('three/addons/postprocessing/EffectComposer.js'),
              import('three/addons/postprocessing/RenderPass.js'),
              import('three/addons/postprocessing/UnrealBloomPass.js'),
            ]);
            cachedPostFxAddons = {
              EffectComposer: ecMod.EffectComposer as unknown as PostFxAddonConstructors['EffectComposer'],
              RenderPass: rpMod.RenderPass as unknown as PostFxAddonConstructors['RenderPass'],
              UnrealBloomPass: ubMod.UnrealBloomPass as unknown as PostFxAddonConstructors['UnrealBloomPass'],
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

function disposeActiveSceneGraph(state: SharedWebgl3dState): void {
  const hadMountedScene = state.scene !== null || state.disposables.length > 0;
  for (let i = 0; i < state.disposables.length; i++) {
    try {
      state.disposables[i].dispose();
    } catch {
      // Ignore individual disposal failures during cleanup.
    }
  }
  state.disposables = [];
  state.animatedMeshes = [];
  state.animatedLights = [];
  state.waterTimeUniforms = [];
  state.clothTimeUniforms = [];
  state.activeClipPlanes = [];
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

  const state: SharedWebgl3dState = {
    THREE,
    renderer,
    canvas,
    isSoftwareGl,
    contextLost: false,
    scene: null,
    camera: null,
    envTexture: null,
    envRenderTarget: null,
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
    cameraPoseScratch: { posX: 0, posY: 0, posZ: 0, targetX: 0, targetY: 0, targetZ: 0, rollDeg: 0 },
    cameraShakeScratch: { posX: 0, posY: 0, posZ: 0, pitchDeg: 0, yawDeg: 0, rollDeg: 0 },
    activeSceneKey: '',
    animatedMeshes: [],
    animatedLights: [],
    hasAnyGazeNode: false,
    scratchVecA: new THREE.Vector3(),
    scratchVecB: new THREE.Vector3(),
    waterTimeUniforms: [],
    clothTimeUniforms: [],
    activeClipPlanes: [],
    clipEvalScratch: { nx: 0, ny: 1, nz: 0, constant: 0 },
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
): ThreeNS.ShaderMaterial {
  const timeUniform = { value: 0 };
  waterTimeUniforms.push(timeUniform);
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
        vec2 basisScale = vec2(
          max(0.001, length(modelMatrix[0].xyz)),
          max(0.001, length(modelMatrix[1].xyz))
        );
        vec2 wp = position.xy * basisScale;
        float t = uTime * uSpeed;
        float h = evalSwell(wp, t, uWaveFreq, uWaveAmp);

        vec3 p = position;
        p.z += h / max(0.001, length(modelMatrix[2].xyz));

        vec3 tx = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
        vec3 ty = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
        vPlaneTangentX = tx;
        vPlaneTangentY = ty;
        vPlaneNormal = normalize(cross(tx, ty));
        vLocalPlanar = wp;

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
      uniform float uOpacity;
      uniform vec3 uSunDir;
      uniform float uFogEnabled;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uFogNearOffset;
      uniform float uFogMaxFactor;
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
        vec3 wf = evalWaveField(vLocalPlanar, t, uWaveFreq, uWaveAmp);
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
        float fresnel = pow(1.0 - ndotv, 3.4) * uReflectivity;
        float crest = smoothstep(-max(0.001, uWaveAmp), max(0.001, uWaveAmp), waveH);
        vec3 col = mix(uDeepColor, uBaseColor, 0.35 + crest * 0.65);
        col = mix(col, uHighlightColor, clamp(fresnel, 0.0, 0.90));

        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 64.0) * (0.40 + 0.85 * uReflectivity);
        col += uHighlightColor * spec;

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

function attachClothWaveToMaterial(
  THREE: typeof ThreeNS,
  mat: ThreeNS.MeshStandardMaterial | ThreeNS.MeshPhysicalMaterial | ThreeNS.MeshToonMaterial,
  cloth: NormalizedWebgl3dClothWave,
  clothTimeUniforms: Array<{ value: number }>,
): void {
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
  mat.customProgramCacheKey = () => `omniflow_cloth_${pinMode}_${axisMode}`;
  mat.onBeforeCompile = (shader) => {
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
    emissiveRimCounter?: { count: number };
    atlasRegistry?: Map<string, { baseTex: ThreeNS.CanvasTexture }>;
  },
): ThreeNS.Material {
  const m = spec || {};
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

  const canvasSpec = normalizeWebgl3dCanvasMap(m.canvasMap, { isDraft: opts?.isDraft });
  const atlasEntry =
    canvasSpec.enabled && canvasSpec.atlasId && opts?.atlasRegistry
      ? opts.atlasRegistry.get(canvasSpec.atlasId) ?? null
      : null;
  let canvasTexSet: {
    map: ThreeNS.CanvasTexture | null;
    bumpMap?: ThreeNS.CanvasTexture | null;
    roughnessMap?: ThreeNS.CanvasTexture | null;
  };
  if (atlasEntry) {
    const slotTf = getAtlasSlotTransform(canvasSpec.atlasSlot);
    const halfTexel = 0.5 / WEBGL3D_ATLAS_CANVAS_SIZE;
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
  } else {
    const canAttachCanvasMap =
      canvasSpec.enabled && (!opts?.canvasMapCounter || opts.canvasMapCounter.count < WEBGL3D_MAX_CANVAS_MAPS);
    canvasTexSet = canAttachCanvasMap
      ? buildProceduralCanvasTextureSet(THREE, canvasSpec, opts?.maxAnisotropy ?? 4, disposables)
      : { map: null };
    if (canvasTexSet.map && opts?.canvasMapCounter) {
      opts.canvasMapCounter.count += 1;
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

  const albedoMap = canvasTex ?? noiseMaps.albedoTex;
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

  const rimSpec = normalizeWebgl3dEmissiveRim(m.emissiveRim);
  const attachRimIfAllowed = (targetMat: ThreeNS.Material) => {
    if (!rimSpec.enabled) return;
    if (opts?.emissiveRimCounter && opts.emissiveRimCounter.count >= WEBGL3D_MAX_EMISSIVE_RIMS) {
      return;
    }
    attachEmissiveRimToMaterial(THREE, targetMat, rimSpec);
    if (opts?.emissiveRimCounter) opts.emissiveRimCounter.count += 1;
  };

  const effectiveBumpMap = canvasTexSet.bumpMap ?? noiseMaps.bumpTex;
  const effectiveBumpScale = canvasTexSet.bumpMap ? canvasSpec.bump.scale : noiseSpec.bumpScale;
  const effectiveRoughnessMap = canvasTexSet.roughnessMap ?? noiseMaps.roughnessTex;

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
    attachRimIfAllowed(toonMat);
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
  disposables.push(mat);
  return mat;
}

function rebuildScene(
  state: SharedWebgl3dState,
  config: NormalizedWebgl3dConfig,
  backW: number,
  backH: number,
  shotId?: string,
): void {
  const { THREE, renderer } = state;
  disposeActiveSceneGraph(state);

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

  if (config.skyEnabled || config.hasExplicitSkyExposure) {
    renderer.toneMappingExposure = config.skyExposure;
  }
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
    if (skyTex) {
      state.disposables.push(skyTex);
      if (!state.envRenderTarget) {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envRt = pmrem.fromEquirectangular(skyTex);
        scene.environment = envRt.texture;
        if ('environmentIntensity' in scene) {
          (scene as ThreeNS.Scene & { environmentIntensity: number }).environmentIntensity =
            config.skyEnvIntensity !== null
              ? config.skyEnvIntensity
              : clamp(config.skyExposure * 0.72, 0.25, 1.4);
        }
        state.envTexture = envRt.texture;
        envRt.dispose();
        pmrem.dispose();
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
  }

  // Camera
  const camera = new THREE.PerspectiveCamera(config.cameraFov, backW / Math.max(1, backH), 0.1, 250);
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

  const primaryShadowIdx = resolveWebgl3dShadowLightIndex(lightSpecs);
  const shadowMapSize = config.quality.enabled ? config.quality.shadowMapSize : 512;
  const allowShadowsThisScene = !state.isSoftwareGl && config.quality.allowShadows && shadowMapSize > 0;
  for (let li = 0; li < lightSpecs.length; li++) {
    const ls = lightSpecs[li];
    const col = sanitizeHex(ls.color, '#FFFFFF');
    const intensity = clamp(isFiniteNum(ls.intensity) ? ls.intensity : 1, 0, 12);
    const pos = toVec3Tuple(ls.position, [4, 6, 4]);
    const shouldCastShadow = allowShadowsThisScene && li === primaryShadowIdx;
    const pulseSpec = normalizeWebgl3dLightPulse(ls.pulse);
    let createdLight: ThreeNS.Light;
    switch (ls.type) {
      case 'ambient':
        createdLight = new THREE.AmbientLight(col, intensity);
        break;
      case 'hemisphere':
        createdLight = new THREE.HemisphereLight(col, sanitizeHex(ls.groundColor, '#1E293B'), intensity);
        break;
      case 'point': {
        const dist = clamp(isFiniteNum(ls.distance) ? ls.distance : 60, 0, 200);
        const decay = clamp(isFiniteNum(ls.decay) ? ls.decay : 2, 0, 4);
        const pl = new THREE.PointLight(col, intensity, dist, decay);
        pl.position.set(pos[0], pos[1], pos[2]);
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
    if (pulseSpec.enabled) {
      state.animatedLights.push({
        light: createdLight,
        baseIntensity: intensity,
        baseColorHex: col,
        pulse: pulseSpec,
        scratchColor: new THREE.Color(col),
      });
    }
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
  const emissiveRimCounter = { count: 0 };
  const atlasRegistry = new Map<string, { baseTex: ThreeNS.CanvasTexture }>();
  if (typeof document !== 'undefined') {
    const atlasBuckets = new Map<string, NormalizedWebgl3dCanvasMap[]>();
    const collectAtlasSpec = (rawCanvas: Webgl3dCanvasMapSpec | undefined) => {
      if (!rawCanvas || typeof rawCanvas !== 'object') return;
      const spec = normalizeWebgl3dCanvasMap(rawCanvas, { isDraft: isDraftMode });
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
    for (const [atlasId, specs] of atlasBuckets.entries()) {
      if (canvasMapCounter.count >= WEBGL3D_MAX_CANVAS_MAPS) break;
      const cvs = document.createElement('canvas');
      cvs.width = WEBGL3D_ATLAS_CANVAS_SIZE;
      cvs.height = WEBGL3D_ATLAS_CANVAS_SIZE;
      const actx = cvs.getContext('2d');
      if (!actx) continue;
      for (let ti = 0; ti < specs.length; ti++) {
        const sp = specs[ti];
        const slotTf = getAtlasSlotTransform(sp.atlasSlot);
        actx.save();
        actx.translate(slotTf.pxX, slotTf.pxY);
        actx.beginPath();
        actx.rect(0, 0, WEBGL3D_ATLAS_TILE_SIZE, WEBGL3D_ATLAS_TILE_SIZE);
        actx.clip();
        if (sp.coordSpace === 'pixel' && sp.size !== WEBGL3D_ATLAS_TILE_SIZE) {
          const tileScale = WEBGL3D_ATLAS_TILE_SIZE / Math.max(1, sp.size);
          actx.scale(tileScale, tileScale);
          renderCanvasMapToContext(actx, sp);
        } else {
          renderCanvasMapToContext(actx, { ...sp, size: WEBGL3D_ATLAS_TILE_SIZE });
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
  const materialMap = new Map<string, ThreeNS.Material>();
  const materialSpecMap = new Map<string, Webgl3dMaterialSpec>();
  for (let i = 0; i < config.materials.length; i++) {
    const ms = config.materials[i];
    try {
      const mat = buildMaterial(THREE, ms, state.disposables, {
        isSoftwareGl: disableTransmission,
        isDraft: isDraftMode,
        maxAnisotropy: maxAniso,
        canvasMapCounter,
        emissiveRimCounter,
        atlasRegistry,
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

  // Selective bloom path decision: 0.5x EffectComposer on capable opaque GPU scenes;
  // additive radial Sprite halos on draft, software GL, transparent hybrid sandwich, or missing addons.
  const useBloomPostPass =
    config.bloom.enabled &&
    !state.isSoftwareGl &&
    config.quality.allowSelectiveBloomPostPass &&
    !config.bloom.forceFallback &&
    !config.transparent &&
    !config.hybridSandwich.forceTransparent3d &&
    Boolean(cachedPostFxAddons);
  const useBloomSpriteFallback = config.bloom.enabled && !useBloomPostPass;
  let sharedBloomGlowTex: ThreeNS.CanvasTexture | null = null;
  let bloomSpriteCount = 0;

  // Two-pass procedural rig builder:
  // Pass 1 creates each node's pivot Group (plus optional Mesh offset by -pivotOffset).
  // Pass 2 wires validated parentId links (orphans, cycles, self-parents, and depth > 16 attach to root scene).
  const parentPlan = resolveWebgl3dParentLinks(config.meshes, WEBGL3D_MAX_RIG_DEPTH);
  const pivotGroups: ThreeNS.Group[] = [];
  const meshIdToPivotGroup = new Map<string, ThreeNS.Group>();
  const pendingGazeTargets: Array<{ nodeIdx: number; targetId: string }> = [];
  let waterCount = 0;
  let springCount = 0;
  let clothCount = 0;
  let outlineCount = 0;
  let trailCount = 0;
  const needFogClampPatch = config.fogEnabled && (config.fogNear > 0.001 || config.fogMax < 0.999);
  const exprRoleByMeshId = new Map<string, Webgl3dExpressionRole>();
  if (config.expressionTrack.enabled) {
    for (const roleKey of WEBGL3D_EXPRESSION_ROLES) {
      const targetId = config.expressionTrack.targets[roleKey];
      if (targetId) exprRoleByMeshId.set(targetId, roleKey);
    }
  }

  // Pre-pass: Static sibling `mergeGroup` batching (up to 16 static meshes sharing materialId -> 1 draw call)
  const mergedSourceIndices = new Set<number>();
  if (cachedMergeGeometriesFn) {
    const mergeBuckets = new Map<string, number[]>();
    for (let i = 0; i < config.meshes.length; i++) {
      const ms = config.meshes[i];
      if (!isMeshEligibleForStaticMerge(ms as unknown as Record<string, unknown>)) continue;
      if (ms.clipExempt === true || ms.clipPlane !== undefined || ms.clipPlanes !== undefined) continue;
      const matId = ms.materialId!.trim();
      if (!materialMap.has(matId)) continue;
      const key = `${ms.mergeGroup!.trim()}::${matId}`;
      let list = mergeBuckets.get(key);
      if (!list) {
        list = [];
        mergeBuckets.set(key, list);
      }
      if (list.length < WEBGL3D_MAX_MERGE_GROUP_SIZE) {
        list.push(i);
      }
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
      const rawGeoms: ThreeNS.BufferGeometry[] = [];
      let anyIndexed = false;
      let anyNonIndexed = false;
      let anyCastShadow = false;
      let anyReceiveShadow = false;
      try {
        for (const idx of indices) {
          const ms = config.meshes[idx];
          const g = buildGeometry(THREE, ms, undefined, undefined, config.quality);
          if (g.index) anyIndexed = true;
          else anyNonIndexed = true;
          rawGeoms.push(g);
          if (ms.castShadow !== false) anyCastShadow = true;
          if (ms.receiveShadow !== false) anyReceiveShadow = true;
        }
        const forceNonIndexed = anyIndexed && anyNonIndexed;
        const prepared: ThreeNS.BufferGeometry[] = [];
        for (let bi = 0; bi < indices.length; bi++) {
          const ms = config.meshes[indices[bi]];
          const pos = toVec3Tuple(ms.position, [0, 0, 0]);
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
          const orig = rawGeoms[bi];
          const normG = normalizeGeometryAttributesForMerge(THREE, orig, forceNonIndexed);
          if (normG !== orig) orig.dispose();
          normG.applyMatrix4(scratchMat4);
          prepared.push(normG);
        }
        const merged = cachedMergeGeometriesFn(prepared, false);
        for (const pg of prepared) pg.dispose();
        if (!merged) {
          throw new Error(`mergeGeometries returned null for "${key}"`);
        }
        state.disposables.push(merged);
        const mergedMesh = new THREE.Mesh(merged, sharedMat);
        mergedMesh.castShadow = allowShadowsThisScene && anyCastShadow;
        mergedMesh.receiveShadow = allowShadowsThisScene && anyReceiveShadow;
        scene.add(mergedMesh);
        for (const idx of indices) mergedSourceIndices.add(idx);
      } catch (mergeErr) {
        for (const g of rawGeoms) {
          try {
            g.dispose();
          } catch {
            // ignore disposal errors on fallback
          }
        }
        recordWebgl3dRuntimeError({ scope: 'mesh', shotId, itemId: `mergeGroup:${key}`, error: mergeErr });
        console.error(`[OmniFlow webgl_3d] mergeGroup "${key}" failed; falling back to individual meshes:`, mergeErr);
      }
    }
  }

  let instancedCount = 0;

  for (let i = 0; i < config.meshes.length; i++) {
    const ms = config.meshes[i];
    const pivotGroup = new THREE.Group();
    if (typeof ms.id === 'string' && ms.id.trim()) {
      meshIdToPivotGroup.set(ms.id.trim(), pivotGroup);
    }
    const pos = toVec3Tuple(ms.position, [0, 0, 0]);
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
    pivotGroups.push(pivotGroup);

    const kfs = normalizeWebgl3dKeyframes(ms.keyframes);
    const motionTracks = normalizeWebgl3dProceduralMotion(ms.proceduralMotion);
    const rawSpring = normalizeWebgl3dSpringFollow(ms.springFollow);
    const springSpec =
      rawSpring.enabled && springCount < WEBGL3D_MAX_SPRING_NODES
        ? (springCount++, rawSpring)
        : { ...rawSpring, enabled: false };
    const rawWater = normalizeWebgl3dWaterShader(ms.waterShader);
    const useWater = rawWater.enabled && waterCount < WEBGL3D_MAX_WATER_SHADERS;
    if (useWater) waterCount++;
    const rawCloth = normalizeWebgl3dClothWave(ms.clothWave);
    const useCloth = !useWater && rawCloth.enabled && clothCount < WEBGL3D_MAX_CLOTH_SHADERS;
    if (useCloth) clothCount++;
    const audioTracks = normalizeWebgl3dAudioReactive(ms.audioReactive);
    const hasAudioEmissive = audioTracks.some((tr) => tr.target === 'emissiveIntensity');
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

    if (ms.kind !== 'group' && !mergedSourceIndices.has(i)) {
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
          );
        } else {
          const sharedMat = ms.materialId ? materialMap.get(ms.materialId) : undefined;
          const meshRimSpec = normalizeWebgl3dEmissiveRim(ms.emissiveRim);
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
              emissiveRimCounter,
              atlasRegistry,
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
            if (hasOpacityBelowOne && !mat.transparent) {
              mat.transparent = true;
              mat.needsUpdate = true;
            }
            if (useCloth) {
              attachClothWaveToMaterial(THREE, mat, rawCloth, state.clothTimeUniforms);
            }
            if (needFogClampPatch && mat.fog) {
              attachFogClampingToMaterial(mat, config.fogNear, config.fogMax);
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

        const wantInstanced =
          ms.instances !== undefined &&
          ms.instances !== null &&
          instancedCount < WEBGL3D_MAX_INSTANCED_MESHES;
        const normalizedInstances = wantInstanced
          ? normalizeWebgl3dInstances(ms.instances, { isDraft: isDraftMode })
          : [];
        const isInstancedBuilt = normalizedInstances.length > 0;
        let mesh: ThreeNS.Mesh;
        if (isInstancedBuilt) {
          const instMesh = new THREE.InstancedMesh(geom, mat, normalizedInstances.length);
          const scratchPos = new THREE.Vector3();
          const scratchEuler = new THREE.Euler();
          const scratchQuat = new THREE.Quaternion();
          const scratchScale = new THREE.Vector3();
          const scratchMat4 = new THREE.Matrix4();
          const scratchColor = new THREE.Color();
          let anyColor = false;
          for (let ii = 0; ii < normalizedInstances.length; ii++) {
            const inst = normalizedInstances[ii];
            scratchPos.set(inst.p[0], inst.p[1], inst.p[2]);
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
          instancedCount += 1;
          mesh = instMesh;
        } else {
          mesh = new THREE.Mesh(geom, mat);
        }
        if (pivotOffset[0] !== 0 || pivotOffset[1] !== 0 || pivotOffset[2] !== 0) {
          mesh.position.set(-pivotOffset[0], -pivotOffset[1], -pivotOffset[2]);
        }
        mesh.castShadow = allowShadowsThisScene && !useWater && ms.castShadow !== false;
        mesh.receiveShadow = allowShadowsThisScene && ms.receiveShadow !== false;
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

    if (
      hasSpin ||
      kfs.length > 0 ||
      motionTracks.length > 0 ||
      springSpec.enabled ||
      audioTracks.length > 0 ||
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
      state.animatedMeshes.push({
        meshIndex: i,
        parentMeshIndex: parentPlan.parentIndices[i],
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
  }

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
      for (let pi = 0; pi < config.particles.length; pi++) {
        const ps = config.particles[pi];
        const lodCount = applyWebgl3dLodSegmentScale(ps.count, config.quality, 8);
        const scaledSpec = lodCount === ps.count ? ps : { ...ps, count: lodCount };
        const followGrp = ps.followMeshId ? meshIdToPivotGroup.get(ps.followMeshId) ?? null : null;
        const handle = buildParticleSystemHandle(THREE, scaledSpec, dotTex, followGrp, state.disposables);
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
      250,
    );
    state.reflectionPlane = reflPlane;
  }

  // Optional 0.5x res Selective Bloom composer (opaque GPU scenes only)
  if (useBloomPostPass) {
    state.bloomComposer = buildSelectiveBloomComposer(
      THREE,
      renderer,
      scene,
      camera,
      backW,
      backH,
      config.bloom,
      cachedPostFxAddons,
    );
  }

  state.scene = scene;
  state.camera = camera;
}

/**
 * Synchronous composite hook called inside `drawBlueprint2dScene()` BEFORE the 2D stage layers.
 * - Immediately returns `false` on all legacy 2D/2.5D shots (zero overhead, zero `three` load).
 * - When `engineLayer === "webgl_3d"` and Three.js is not loaded yet, triggers lazy load in background
 *   and returns `false` (graceful 2D fallback until ready).
 * - Once loaded, renders into the single shared offscreen `WebGLRenderer` (`<= 0.75x` internal res)
 *   and synchronously blits via `ctx.drawImage()` onto the 2D canvas.
 */
export function drawWebgl3dLayerIfReady(
  ctx: CanvasRenderingContext2D,
  opts: {
    shot: unknown;
    width: number;
    height: number;
    globalSec: number;
    sceneProgress?: number;
    durationSec?: number;
    orbitDeg?: number;
    pitchDeg?: number;
    rollDeg?: number;
    audioLevel?: number;
    audioOpenness?: number;
    audioWidth?: number;
    transparentOverride?: boolean;
  },
): boolean {
  const {
    shot,
    width,
    height,
    globalSec,
    sceneProgress,
    durationSec,
    orbitDeg = 0,
    pitchDeg = 0,
    rollDeg = 0,
    audioLevel = 0,
    audioOpenness,
    audioWidth,
    transparentOverride = false,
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

      const shotRec = shot as { shotId?: string; webgl3d?: unknown; scene3d?: unknown };
      const rawCfg = shotRec.webgl3d ?? shotRec.scene3d;
      const config = normalizeWebgl3dConfig(rawCfg);
      const effectiveTransparent =
        transparentOverride || config.transparent || config.hybridSandwich.forceTransparent3d;
      const effResScale = config.quality.enabled
        ? Math.min(config.resolutionScale, config.quality.resolutionScaleCap)
        : config.resolutionScale;
      const backing = computeWebgl3dBackingSize(width, height, effResScale);

      if (state.canvas.width !== backing.width || state.canvas.height !== backing.height) {
        state.renderer.setSize(backing.width, backing.height, false);
      }

      const sceneKey = `${shotRec.shotId || 'shot'}:${backing.width}x${backing.height}:${effectiveTransparent ? 't' : 'o'}:${JSON.stringify(rawCfg || {})}`;
      if (!state.scene || !state.camera || state.activeSceneKey !== sceneKey) {
        state.hasAnyGazeNode = false;
        rebuildScene(state, effectiveTransparent && !config.transparent ? { ...config, transparent: true } : config, backing.width, backing.height, shotRec.shotId);
        state.activeSceneKey = sceneKey;
      }

      if (!state.scene || !state.camera) return false;

      const t = isFiniteNum(globalSec) ? globalSec : 0;
      const shakeOut = evaluateWebgl3dCameraShake(config.cameraShake, t, state.cameraShakeScratch);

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
      for (let ci = 0; ci < state.clothTimeUniforms.length; ci++) {
        state.clothTimeUniforms[ci].value = t;
      }
      // Animated lights (pulse / flicker / breathe / siren) — zero per-frame alloc
      for (let li = 0; li < state.animatedLights.length; li++) {
        const entry = state.animatedLights[li];
        entry.light.intensity = evaluateWebgl3dLightPulseIntensity(
          entry.pulse,
          entry.baseIntensity,
          t,
        );
        if (entry.pulse.colorA || entry.pulse.colorB) {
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
        : isFiniteNum(durationSec) && durationSec > 0
          ? clamp(t / durationSec, 0, 1)
          : 0;
      const effDur = isFiniteNum(durationSec) && durationSec > 0 ? durationSec : 4.5;

      // Pass 1: evaluate keyframes, proceduralMotion, spin, audioReactive, and blink for every animated node
      for (let i = 0; i < state.animatedMeshes.length; i++) {
        const entry = state.animatedMeshes[i];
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

      // Pass 1b (zero-alloc): opt-in gazeTarget head/eye tracking
      if (state.hasAnyGazeNode) {
        state.scene.updateMatrixWorld(true);
        for (let i = 0; i < state.animatedMeshes.length; i++) {
          const entry = state.animatedMeshes[i];
          if (!entry.gazeSpec.enabled) continue;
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
        if (!entry.springSpec.enabled) continue;
        let drv = entry;
        if (entry.parentMeshIndex >= 0) {
          for (let j = 0; j < state.animatedMeshes.length; j++) {
            if (state.animatedMeshes[j].meshIndex === entry.parentMeshIndex) {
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
          if (!entry.footLockSpec.enabled) continue;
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

      // Post-animation updates: contactShadow, 3D particles, trail ribbons & smart cameraPreset rig tracking
      const needPostWorld =
        Boolean(state.contactShadowFollowGroup) ||
        Boolean(state.cameraTargetGroup) ||
        state.hasAnyTrailNode ||
        state.particleSystems.some((ps) => Boolean(ps.followGroup));
      if (needPostWorld) {
        state.scene.updateMatrixWorld(true);
      }
      for (let pi = 0; pi < state.particleSystems.length; pi++) {
        state.particleSystems[pi].update(t);
      }
      if (state.activeClipPlanes.length > 0) {
        const evalOut = state.clipEvalScratch;
        for (let ci = 0; ci < state.activeClipPlanes.length; ci++) {
          const entry = state.activeClipPlanes[ci];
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
      if (state.hasAnyTrailNode) {
        for (let i = 0; i < state.animatedMeshes.length; i++) {
          const entry = state.animatedMeshes[i];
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
      let activeReflTargetY = tgt[1];
      if (config.cameraPreset.enabled) {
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
        activeReflTargetY = pose.targetY;
      }

      // Optional single planar reflection pass (half-res target)
      if (state.reflectionPlane && state.reflectionTarget && state.reflectionCamera) {
        const planeY = config.planarReflection.y;
        state.reflectionPlane.visible = false;
        state.reflectionCamera.copy(state.camera);
        state.reflectionCamera.position.y = planeY * 2 - state.camera.position.y;
        state.reflectionCamera.lookAt(tgt[0], planeY * 2 - activeReflTargetY, tgt[2]);
        state.renderer.setRenderTarget(state.reflectionTarget);
        state.renderer.clear();
        state.renderer.render(state.scene, state.reflectionCamera);
        state.renderer.setRenderTarget(null);
        state.reflectionPlane.visible = true;
      }

      try {
        // Synchronous render + immediate blit (preserveDrawingBuffer: false safe!)
        state.renderer.setClearColor(new state.THREE.Color(config.backgroundColor), effectiveTransparent ? 0 : 1);
        state.renderer.clear();
        let usedBloomPass = false;
        if (!effectiveTransparent && state.bloomComposer) {
          try {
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
          ctx.fillStyle = config.backgroundColor;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }
        ctx.drawImage(state.canvas, 0, 0, width, height);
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
  const activeShot = shots[activeShotIdx] as { webgl3d?: { lazyDispose?: boolean | Webgl3dLazyDisposeSpec }; scene3d?: { lazyDispose?: boolean | Webgl3dLazyDisposeSpec } } | undefined;
  const activeIs3d = isWebgl3dShot(activeShot);
  const rawLazy =
    opts?.lazyDispose !== undefined
      ? opts.lazyDispose
      : activeShot?.webgl3d?.lazyDispose ?? activeShot?.scene3d?.lazyDispose;
  const policy = normalizeWebgl3dLazyDispose(rawLazy);

  let released = false;
  if (
    shouldReleaseWebgl3dOnShotTransition({
      hasMountedScene: Boolean(sharedState.scene || sharedState.disposables.length > 0),
      activeShotIs3d: activeIs3d,
      lazyDispose: policy,
    })
  ) {
    disposeActiveSceneGraph(sharedState);
    released = true;
  }

  return {
    released,
    activeGpuSceneCount: sharedState.scene ? 1 : 0,
    disposedShotCount: sharedState.disposedShotCount,
  };
}

export function getWebgl3dGpuWindowStats(): {
  hasRenderer: boolean;
  activeGpuSceneCount: number;
  disposedShotCount: number;
  activeClipPlaneCount: number;
} {
  return {
    hasRenderer: Boolean(sharedState),
    activeGpuSceneCount: sharedState?.scene ? 1 : 0,
    disposedShotCount: sharedState?.disposedShotCount ?? 0,
    activeClipPlaneCount: sharedState?.activeClipPlanes.length ?? 0,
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
