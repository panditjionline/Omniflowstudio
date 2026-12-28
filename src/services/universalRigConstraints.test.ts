import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLayeredPropSpec,
  clampRigAngleDeg,
  hasRigConstraint,
  resolveParentChildTransform,
  resolveRigHierarchy,
  rotateAndScalePivotOffset,
  universalObjectBuilder,
  type RigNodeSpec,
} from './universalRigConstraints';

test('clampRigAngleDeg enforces min/max, normalizes swapped bounds, and is a no-op when omitted', () => {
  const none = clampRigAngleDeg(125);
  assert.deepEqual(none, { angleDeg: 125, wasClamped: false });

  const clampedMax = clampRigAngleDeg(95, -45, 60);
  assert.deepEqual(clampedMax, { angleDeg: 60, wasClamped: true });

  const clampedMin = clampRigAngleDeg(-80, -45, 60);
  assert.deepEqual(clampedMin, { angleDeg: -45, wasClamped: true });

  const inside = clampRigAngleDeg(12, -45, 60);
  assert.deepEqual(inside, { angleDeg: 12, wasClamped: false });

  const swapped = clampRigAngleDeg(100, 30, -30);
  assert.deepEqual(swapped, { angleDeg: 30, wasClamped: true });
});

test('hasRigConstraint returns false when optional fields are omitted (100% legacy compatibility)', () => {
  const legacy: RigNodeSpec = { id: 'plain_prop', x: 100, y: 200, rotationDeg: 15, scale: 1.2 };
  assert.equal(hasRigConstraint(legacy), false);

  const resolved = resolveParentChildTransform(
    { x: 500, y: 500, rotationDeg: 90, scale: 2 },
    legacy,
  );
  assert.deepEqual(resolved, {
    id: 'plain_prop',
    x: 100,
    y: 200,
    rotationDeg: 15,
    scale: 1.2,
    wasClamped: false,
    usedFallback: false,
  });
});

test('rigid attachMode inherits parent position, rotated/scaled pivotOffset, rotation, and scale with angle limits', () => {
  const offset = rotateAndScalePivotOffset({ x: 10, y: 0 }, 90, 2);
  assert.ok(Math.abs(offset.x) < 1e-6);
  assert.ok(Math.abs(offset.y - 20) < 1e-6);

  const resolved = resolveParentChildTransform(
    { x: 100, y: 200, rotationDeg: 90, scale: 2 },
    {
      id: 'shield',
      parentId: 'arm',
      attachMode: 'rigid',
      pivotOffset: { x: 10, y: 0 },
      x: 5,
      y: 0,
      rotationDeg: 20,
      scale: 0.5,
      minDeg: -90,
      maxDeg: 100,
    },
  );

  assert.ok(Math.abs(resolved.x - 100) < 1e-6);
  assert.ok(Math.abs(resolved.y - 230) < 1e-6);
  assert.equal(resolved.rotationDeg, 100);
  assert.equal(resolved.wasClamped, true);
  assert.equal(resolved.scale, 1);
  assert.equal(resolved.attachMode, 'rigid');
});

test('hinge attachMode pins child pivot to parent anchor and supports relative and world-space rotation', () => {
  const parent = { x: 50, y: 50, rotationDeg: 45, scale: 1 };
  const relativeHinge = resolveParentChildTransform(parent, {
    id: 'door',
    parentId: 'frame',
    attachMode: 'hinge',
    pivotOffset: { x: 0, y: 0 },
    rotationDeg: 30,
    minDeg: 0,
    maxDeg: 60,
  });
  assert.equal(relativeHinge.rotationDeg, 60);
  assert.equal(relativeHinge.wasClamped, true);

  const worldHinge = resolveParentChildTransform(
    parent,
    {
      id: 'lantern',
      parentId: 'hand',
      attachMode: 'hinge',
      pivotOffset: { x: 0, y: 10 },
      rotationDeg: 5,
      minDeg: -20,
      maxDeg: 20,
    },
    { worldSpaceHinge: true },
  );
  assert.equal(worldHinge.rotationDeg, 5);
  assert.equal(worldHinge.wasClamped, false);
});

test('follow attachMode smoothly tracks parent anchor using followLag', () => {
  const resolved = resolveParentChildTransform(
    { x: 100, y: 200, rotationDeg: 40, scale: 1 },
    {
      id: 'fairy',
      parentId: 'hero',
      attachMode: 'follow',
      pivotOffset: { x: 0, y: 0 },
      x: 0,
      y: 0,
      rotationDeg: 0,
      rigConstraint: { followLag: 0.25, maxDeg: 20 },
    },
  );
  assert.equal(resolved.x, 25);
  assert.equal(resolved.y, 50);
  assert.equal(resolved.rotationDeg, 10);
  assert.equal(resolved.attachMode, 'follow');
});

test('resolveRigHierarchy sorts parent-before-child, handles missing parents, and breaks cycles safely', () => {
  const nodes: RigNodeSpec[] = [
    // Child placed BEFORE parent on purpose
    {
      id: 'sword',
      parentId: 'hand',
      attachMode: 'rigid',
      pivotOffset: { x: 10, y: 0 },
      rotationDeg: 10,
      scale: 1,
    },
    {
      id: 'hand',
      parentId: 'hero',
      attachMode: 'rigid',
      pivotOffset: { x: 20, y: 0 },
      rotationDeg: 0,
      scale: 1,
    },
    { id: 'hero', x: 100, y: 100, rotationDeg: 0, scale: 1 },
    // Missing parent fallback
    { id: 'orphan', parentId: 'missing_node', attachMode: 'rigid', x: 12, y: 34, rotationDeg: 5 },
    // Cycle A <-> B
    { id: 'cyc_a', parentId: 'cyc_b', attachMode: 'rigid', x: 10, y: 10 },
    { id: 'cyc_b', parentId: 'cyc_a', attachMode: 'rigid', x: 20, y: 20 },
  ];

  const map = resolveRigHierarchy(nodes);
  assert.equal(map.get('sword')?.x, 130);
  assert.equal(map.get('sword')?.y, 100);
  assert.equal(map.get('sword')?.rotationDeg, 10);
  assert.equal(map.get('orphan')?.usedFallback, true);
  assert.equal(map.get('orphan')?.x, 12);
  assert.ok(map.get('cyc_a'));
  assert.ok(map.get('cyc_b'));
});

test('universalObjectBuilder composes 6-12 volumetric layers with strictly 6-digit hex colors', () => {
  const archetypes = ['orb', 'cylinder', 'box', 'arch', 'emblem', 'body'] as const;
  for (const archetype of archetypes) {
    const shapes = universalObjectBuilder({
      archetype,
      baseColor: '#D9770688', // should normalize to 6-digit hex
      accentColor: '#FDE68A',
      width: 48,
      height: 52,
      lightDirectionDeg: 35,
    });
    assert.ok(
      shapes.length >= 6 && shapes.length <= 12,
      `Expected 6..12 layers for ${archetype}, got ${shapes.length}`,
    );
    for (const sh of shapes) {
      for (const colorVal of [sh.fill, sh.stroke]) {
        if (typeof colorVal === 'string') {
          assert.match(colorVal, /^#[0-9A-Fa-f]{6}$/, `Color must be 6-digit hex, got ${colorVal}`);
        }
      }
    }
  }

  // Capped at <= 12 layers even when many extraLayers are provided
  const prop = buildLayeredPropSpec(
    {
      archetype: 'emblem',
      baseColor: '#2563EB',
      extraLayers: Array.from({ length: 10 }, (_, idx) => ({
        kind: 'circle',
        cx: idx,
        cy: 0,
        r: 2,
        fill: '#F8FAFC',
        opacity: 0.4,
      })),
    },
    { id: 'royal_emblem', parentId: 'chariot', attachMode: 'rigid', x: 0.5, y: 0.5 },
  );
  assert.equal(prop.type, 'custom');
  assert.equal(prop.parentId, 'chariot');
  assert.equal(prop.attachMode, 'rigid');
  assert.ok((prop.customShapes?.length ?? 0) >= 6 && (prop.customShapes?.length ?? 0) <= 12);
});
