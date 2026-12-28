import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { resolveEffectiveSfxEnabled } from './browserNativeMp4Engine';
import { resolveParentChildTransform } from './universalRigConstraints';

test('resolveEffectiveSfxEnabled defaults to true for legacy JSON and respects explicit OFF/ON', () => {
  // Legacy parity: omitted toggle + omitted JSON cinemaSfx => true
  assert.equal(resolveEffectiveSfxEnabled(undefined, undefined), true);
  assert.equal(resolveEffectiveSfxEnabled(undefined, {}), true);

  // JSON audio.cinemaSfx: false disables SFX when caller omits override
  assert.equal(resolveEffectiveSfxEnabled(undefined, { cinemaSfx: false }), false);
  assert.equal(resolveEffectiveSfxEnabled(undefined, { cinemaSfx: true }), true);

  // Explicit user toggle always wins over JSON value
  assert.equal(resolveEffectiveSfxEnabled(false, { cinemaSfx: true }), false);
  assert.equal(resolveEffectiveSfxEnabled(true, { cinemaSfx: false }), true);
});

test('browserNativeMp4Engine gates explicit shot.sfx cues behind effectiveSfxEnabled (no leak when OFF)', () => {
  const src = fs.readFileSync(path.resolve('src/services/browserNativeMp4Engine.ts'), 'utf8');
  assert.doesNotMatch(
    src,
    /enableAutoSfx:\s*enableAutoSfx\s*\|\|\s*explicitShotSfx\.length\s*>\s*0/,
    'explicitShotSfx must never force SFX back ON when user switched SFX OFF',
  );
  const gatedMatches = src.match(/const explicitShotSfx = effectiveSfxEnabled \? collectExplicitShotSfxCues\(scenes\) : \[\];/g) ?? [];
  assert.equal(
    gatedMatches.length,
    2,
    'Both exportBrowserNativeMp4 and exportMasterAudioWav must gate explicitShotSfx behind effectiveSfxEnabled',
  );
});

test('hinge rig constraint preserves child orientation when minDeg/maxDeg are -15..15 with worldSpaceHinge', () => {
  const neutralParent = { x: 200, y: 300, rotationDeg: 0, scale: 1 };
  const childNeutral = resolveParentChildTransform(neutralParent, {
    id: 'neha_left_arm',
    parentId: 'neha_torso',
    attachMode: 'hinge',
    pivotOffset: { x: -20, y: -27 },
    rotationDeg: 0,
    minDeg: -15,
    maxDeg: 15,
  });
  assert.equal(childNeutral.rotationDeg, 0);
  assert.equal(childNeutral.wasClamped, false);

  const tiltedParent = { x: 200, y: 300, rotationDeg: 22, scale: 1 };
  const childWorldSafe = resolveParentChildTransform(
    tiltedParent,
    {
      id: 'neha_left_arm',
      parentId: 'neha_torso',
      attachMode: 'hinge',
      pivotOffset: { x: -20, y: -27 },
      rotationDeg: -4,
      minDeg: -15,
      maxDeg: 15,
    },
    { worldSpaceHinge: true },
  );
  assert.equal(childWorldSafe.rotationDeg, -4);
  assert.equal(childWorldSafe.wasClamped, false);
});
