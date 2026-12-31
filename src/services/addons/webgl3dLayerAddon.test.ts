import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { attachFogClampingToMaterial, buildToonMaterial } from './webgl3d/toonMaterialHelper';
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
import { buildJsonSourceMap, lookupJsonSourceLocation } from './webgl3d/jsonSourceMap';
import { validateWebgl3dShotConfig, type Webgl3dValidationDiagnostic } from './webgl3d/webgl3dValidator';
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

