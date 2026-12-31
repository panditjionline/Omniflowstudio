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
  WEBGL3D_DRAFT_MAX_CANVAS_TEX_SIZE,
  deriveGrayscaleReliefBuffer,
  renderCanvasMapToContext,
} from './webgl3d/proceduralCanvasTexture';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  WEBGL3D_ATLAS_TILE_SIZE,
  WEBGL3D_DRAFT_MAX_INSTANCES_PER_MESH,
  WEBGL3D_MAX_INSTANCED_MESHES,
  WEBGL3D_MAX_INSTANCES_PER_MESH,
  WEBGL3D_MAX_MERGE_GROUP_SIZE,
  getAtlasSlotTransform,
  isMeshEligibleForStaticMerge,
  normalizeGeometryAttributesForMerge,
  normalizeWebgl3dInstances,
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
  normalizeWebgl3dSpringFollow,
  normalizeWebgl3dTubePath,
  normalizeWebgl3dTubeTaper,
  normalizeWebgl3dWaterShader,
  resolveWebgl3dCanvasMaterialFlags,
  resolveWebgl3dMaterialFog,
  resolveWebgl3dParentLinks,
  resolveWebgl3dShadowLightIndex,
  resolveWebgl3dTransmissionParams,
  sampleProceduralPatternValue,
  WEBGL3D_MAX_CANVAS_TEX_SIZE,
  WEBGL3D_MAX_EXTRUDE_POINTS,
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
  WEBGL3D_MAX_PARTICLES_PER_SYSTEM,
  WEBGL3D_MAX_PARTICLE_SYSTEMS,
  WEBGL3D_MAX_TRAIL_RIBBONS,
} from './webgl3dLayerAddon';
import { attachEmissiveRimToMaterial } from './webgl3d/cinematicLightingHelper';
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
  createCompactAiBuilderContract,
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
