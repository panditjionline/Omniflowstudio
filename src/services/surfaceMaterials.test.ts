import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSurfaceGradientStops,
  getNeutralSurfaceMaterial,
  isSurfaceMaterialEnabled,
  resolveSurfaceMaterial,
  SURFACE_MATERIAL_PRESETS,
  type SurfaceMaterialConfig,
} from './surfaceMaterials';

const HEX6_RE = /^#[0-9A-Fa-f]{6}$/;

test('surfaceMaterials returns shared frozen neutral spec when omitted or disabled (zero overhead/mutation)', () => {
  const neutral = getNeutralSurfaceMaterial();
  assert.equal(Object.isFrozen(neutral), true);
  assert.equal(neutral.usesFilterBlur, false);
  assert.equal(isSurfaceMaterialEnabled(undefined), false);
  assert.equal(isSurfaceMaterialEnabled({ enabled: false, preset: 'metallic' }), false);
  assert.equal(resolveSurfaceMaterial(), neutral);
  assert.equal(resolveSurfaceMaterial({ enabled: false, preset: 'cosmic_glass' }), neutral);
});

test('surfaceMaterials presets emit strictly 6-digit hex colors and zero ctx.filter blurs', () => {
  const presetNames = ['matte', 'gloss', 'metallic', 'cosmic_glass', 'velvet'] as const;
  for (const preset of presetNames) {
    // Pure preset default returns shared frozen object (zero allocation)
    const resolved = resolveSurfaceMaterial({ enabled: true, preset });
    assert.equal(resolved, SURFACE_MATERIAL_PRESETS[preset]);
    assert.equal(resolved.usesFilterBlur, false);
    assert.match(resolved.sheenHex, HEX6_RE);
    assert.match(resolved.rimHex, HEX6_RE);
    assert.match(resolved.shadowHex, HEX6_RE);
    assert.ok(resolved.sheenOpacity >= 0 && resolved.sheenOpacity <= 1);
    assert.ok(resolved.rimOpacity >= 0 && resolved.rimOpacity <= 1);
  }
});

test('surfaceMaterials tints custom baseColor (normalizing #RRGGBBAA -> #RRGGBB) and builds 3 safe gradient stops', () => {
  const cfg: SurfaceMaterialConfig = {
    enabled: true,
    preset: 'metallic',
    baseColor: '#D97706CC',
    intensity: 1.2,
  };
  const snapshot = JSON.stringify(cfg);

  const spec = resolveSurfaceMaterial(cfg);
  assert.match(spec.sheenHex, HEX6_RE);
  assert.match(spec.rimHex, HEX6_RE);
  assert.match(spec.shadowHex, HEX6_RE);
  assert.equal(spec.usesFilterBlur, false);
  assert.ok(spec.sheenOpacity <= 0.85);
  assert.ok(spec.rimOpacity <= 0.85);

  const stops = buildSurfaceGradientStops(spec, '#D9770688');
  assert.equal(stops.length, 3);
  for (const stop of stops) {
    assert.match(stop.color, HEX6_RE);
    assert.ok(stop.offset >= 0 && stop.offset <= 1);
    assert.ok(stop.opacity >= 0 && stop.opacity <= 1);
  }

  assert.equal(JSON.stringify(cfg), snapshot);
});
