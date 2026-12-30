import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WEBGL3D_MAX_KEYFRAMES_PER_MESH,
  WEBGL3D_MAX_LIGHTS,
  WEBGL3D_MAX_MATERIALS,
  WEBGL3D_MAX_MESHES,
  WEBGL3D_MAX_RESOLUTION_SCALE,
  WEBGL3D_MAX_RIG_DEPTH,
  WEBGL3D_MIN_RESOLUTION_SCALE,
  computeWebgl3dBackingSize,
  disposeWebgl3dAddon,
  drawWebgl3dLayerIfReady,
  evaluateWebgl3dMeshKeyframes,
  isWebgl3dShot,
  normalizeWebgl3dConfig,
  normalizeWebgl3dKeyframes,
  resolveWebgl3dParentLinks,
} from './webgl3dLayerAddon';
import { createCompactAiBuilderContract } from '../blueprintSchemaValidator';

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

  // Chain deeper than WEBGL3D_MAX_RIG_DEPTH (12) detaches deeper nodes safely to root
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

test('_aiBuilderContract.optionalAddons.webgl3d documents capsule, hierarchy, and keyframes', () => {
  const addons = createCompactAiBuilderContract().optionalAddons!;
  const webgl3d = addons.webgl3d as Record<string, unknown>;
  assert.equal(webgl3d.status, 'active');
  assert.ok(String(webgl3d.schema).includes('0.4..0.75'));
  assert.ok(String(webgl3d.primitives).includes('capsule'));
  assert.ok(String(webgl3d.hierarchy).includes('parentId'));
  assert.ok(String(webgl3d.hierarchy).includes('pivotOffset'));
  assert.ok(String(webgl3d.keyframes).includes('sceneProgress'));
});
