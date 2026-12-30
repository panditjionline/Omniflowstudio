import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyExtendedCanvasEffects,
  evaluateCustomEasing,
  evaluateExtendedKeyframeProps,
  hasExtendedKeyframeProps,
  interpolateCssColor,
  normalizeCubicBezier,
  solveCubicBezier,
  solveSpringEasing,
} from './universalKeyframeAddon';
import { evaluateBlueprintEasing } from '../blueprintCinematicFx';
import { evaluateKeyframes } from '../blueprint2dSceneEngine';
import { createCompactAiBuilderContract } from '../blueprintSchemaValidator';

test('solveCubicBezier handles endpoints, linear, easing curves, and safe clamping', () => {
  assert.equal(solveCubicBezier(0, [0.25, 0.1, 0.25, 1]), 0);
  assert.equal(solveCubicBezier(1, [0.25, 0.1, 0.25, 1]), 1);
  assert.equal(solveCubicBezier(-0.5, [0.25, 0.1, 0.25, 1]), 0);
  assert.equal(solveCubicBezier(1.5, [0.25, 0.1, 0.25, 1]), 1);

  // Linear identity
  assert.ok(Math.abs(solveCubicBezier(0.35, [0, 0, 1, 1]) - 0.35) < 1e-6);

  // Ease-out rises faster than linear at mid-progress
  const easeOutMid = solveCubicBezier(0.5, [0, 0, 0.58, 1]);
  assert.ok(easeOutMid > 0.65 && easeOutMid < 0.85, `Expected ease-out > 0.65, got ${easeOutMid}`);

  // Out-of-bounds tuple clamped safely
  assert.deepEqual(normalizeCubicBezier([-1, 5, 2, -4]), [0, 2, 1, -2]);
  assert.equal(normalizeCubicBezier([0.1, 0.2, 0.3]), null);
});

test('solveSpringEasing is deterministic seek-exact and covers under/critical/over damped regimes', () => {
  assert.equal(solveSpringEasing(0, { stiffness: 200, damping: 12, mass: 1 }), 0);
  assert.equal(solveSpringEasing(1, { stiffness: 200, damping: 12, mass: 1 }), 1);

  // Deterministic seek-exact: repeated calls out of order produce identical values
  const a = solveSpringEasing(0.37, { stiffness: 260, damping: 14, mass: 1 });
  const b = solveSpringEasing(0.82, { stiffness: 260, damping: 14, mass: 1 });
  const aAgain = solveSpringEasing(0.37, { stiffness: 260, damping: 14, mass: 1 });
  assert.equal(a, aAgain);
  assert.ok(Number.isFinite(b));

  // Underdamped spring overshoots > 1 before settling at 1
  let peak = 0;
  for (let i = 0; i <= 40; i++) {
    peak = Math.max(peak, solveSpringEasing(i / 40, { stiffness: 320, damping: 10, mass: 1 }));
  }
  assert.ok(peak > 1.02, `Expected underdamped overshoot > 1.02, got ${peak}`);

  // Critically damped (zeta ≈ 1) stays monotonic <= 1
  const critMid = solveSpringEasing(0.5, { stiffness: 100, damping: 20, mass: 1 });
  assert.ok(critMid > 0 && critMid <= 1.001, `Expected crit mid in (0, 1], got ${critMid}`);

  // Overdamped (zeta > 1) stays smooth and <= 1
  const overMid = solveSpringEasing(0.5, { stiffness: 100, damping: 40, mass: 1 });
  assert.ok(overMid > 0 && overMid <= 1.001, `Expected overdamped mid in (0, 1], got ${overMid}`);

  // evaluateCustomEasing returns undefined when neither option is given
  assert.equal(evaluateCustomEasing(0.5, {}), undefined);
  assert.equal(evaluateCustomEasing(0.5, undefined), undefined);
});

test('evaluateBlueprintEasing hooks cubicBezier and spring without changing legacy behavior', () => {
  const legacyMid = evaluateBlueprintEasing(0.5, 'ease_in_out');
  assert.ok(Math.abs(legacyMid - 0.5) < 1e-6);

  const bezMid = evaluateBlueprintEasing(0.5, 'ease_in_out', {
    cubicBezier: [0, 0, 0.2, 1],
  });
  assert.ok(bezMid > 0.75, `Expected snappy cubicBezier mid > 0.75, got ${bezMid}`);

  const sprMid = evaluateBlueprintEasing(0.4, 'linear', {
    spring: { stiffness: 250, damping: 12, mass: 1 },
  });
  assert.ok(sprMid > 0.4, `Expected spring mid > 0.4, got ${sprMid}`);
});

test('interpolateCssColor interpolates hex, short hex, rgb, rgba and falls back safely', () => {
  assert.equal(interpolateCssColor('#000000', '#FFFFFF', 0), '#000000');
  assert.equal(interpolateCssColor('#000000', '#FFFFFF', 1), '#FFFFFF');
  assert.equal(interpolateCssColor('#000', '#FFF', 0.5), '#808080');
  assert.equal(interpolateCssColor('rgb(0, 100, 200)', 'rgb(100, 200, 200)', 0.5), '#3296C8');
  assert.equal(
    interpolateCssColor('rgba(255, 0, 0, 0)', 'rgba(255, 0, 0, 1)', 0.5),
    'rgba(255, 0, 0, 0.5)',
  );
  assert.equal(interpolateCssColor('var(--a)', 'var(--b)', 0.2), 'var(--a)');
  assert.equal(interpolateCssColor('var(--a)', 'var(--b)', 0.8), 'var(--b)');
});

test('hasExtendedKeyframeProps and evaluateExtendedKeyframeProps preserve zero overhead and clamp bounds', () => {
  const legacy = [
    { t: 0, x: 10, y: 20, opacity: 0 },
    { t: 1, x: 50, y: 60, opacity: 1 },
  ];
  assert.equal(hasExtendedKeyframeProps(legacy), false);
  assert.equal(evaluateExtendedKeyframeProps(legacy, 0.5), null);

  const ext = [
    { t: 0, blur: -4, fill: '#000000', strokeWidth: -5, clipProgress: -1, shadowBlur: -3 },
    { t: 1, blur: 40, fill: '#FFFFFF', strokeWidth: 99, clipProgress: 2.5, shadowBlur: 80 },
  ];
  assert.equal(hasExtendedKeyframeProps(ext), true);

  const start = evaluateExtendedKeyframeProps(ext, 0)!;
  assert.equal(start.blur, 0);
  assert.equal(start.strokeWidth, 0);
  assert.equal(start.clipProgress, 0);
  assert.equal(start.shadowBlur, 0);
  assert.equal(start.fill, '#000000');

  const end = evaluateExtendedKeyframeProps(ext, 1)!;
  assert.equal(end.blur, 8);
  assert.equal(end.strokeWidth, 40);
  assert.equal(end.clipProgress, 1);
  assert.equal(end.shadowBlur, 18);
  assert.equal(end.fill, '#FFFFFF');

  const mid = evaluateExtendedKeyframeProps(ext, 0.5)!;
  assert.ok(mid.blur! > 0 && mid.blur! <= 8);
  assert.ok(mid.strokeWidth! > 0 && mid.strokeWidth! <= 40);
  assert.ok(mid.clipProgress! > 0 && mid.clipProgress! <= 1);
  assert.ok(mid.shadowBlur! > 0 && mid.shadowBlur! <= 18);
  assert.ok(typeof mid.fill === 'string' && mid.fill.startsWith('#'));
});

test('evaluateKeyframes integrates extended properties & custom easing while keeping legacy output clean', () => {
  const base = { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 };
  const legacyOut = evaluateKeyframes(
    [
      { t: 0, x: 0, opacity: 0 },
      { t: 1, x: 100, opacity: 1, easing: 'linear' },
    ],
    0.5,
    base,
  );
  assert.equal(legacyOut.x, 50);
  assert.equal('blur' in legacyOut, false);
  assert.equal('fill' in legacyOut, false);
  assert.equal('clipProgress' in legacyOut, false);

  const extOut = evaluateKeyframes(
    [
      { t: 0, x: 0, blur: 6, fill: '#000000', strokeWidth: 2, clipProgress: 0, shadowBlur: 0 },
      {
        t: 1,
        x: 100,
        blur: 0,
        fill: '#FF0000',
        strokeWidth: 10,
        clipProgress: 1,
        shadowBlur: 12,
        cubicBezier: [0, 0, 1, 1],
      },
    ],
    0.5,
    base,
  );
  assert.ok(Math.abs(extOut.x - 50) < 1e-4);
  assert.ok(Math.abs((extOut.blur ?? -1) - 3) < 1e-4);
  assert.equal(extOut.fill, '#800000');
  assert.ok(Math.abs((extOut.strokeWidth ?? -1) - 6) < 1e-4);
  assert.ok(Math.abs((extOut.clipProgress ?? -1) - 0.5) < 1e-4);
  assert.ok(Math.abs((extOut.shadowBlur ?? -1) - 6) < 1e-4);
});

test('applyExtendedCanvasEffects applies clamped filter, shadowBlur, and clipProgress reveal', () => {
  const calls: string[] = [];
  const ctxMock = {
    filter: 'none',
    shadowBlur: 0,
    beginPath() {
      calls.push('beginPath');
    },
    rect(x: number, y: number, w: number, h: number) {
      calls.push(`rect:${x},${y},${w},${h}`);
    },
    clip() {
      calls.push('clip');
    },
  } as unknown as CanvasRenderingContext2D;

  applyExtendedCanvasEffects(
    ctxMock,
    { blur: 15, shadowBlur: 40, clipProgress: 0.5 },
    { x: 10, y: 20, w: 100, h: 50 },
    1,
  );
  assert.equal(ctxMock.filter, 'blur(8.00px)');
  assert.equal(ctxMock.shadowBlur, 18);
  assert.deepEqual(calls, ['beginPath', 'rect:10,20,50,50', 'clip']);
});

test('_aiBuilderContract.optionalAddons.universalKeyframesPlus status is active', () => {
  const contract = createCompactAiBuilderContract();
  const plus = contract.optionalAddons?.universalKeyframesPlus as Record<string, unknown> | undefined;
  assert.ok(plus);
  assert.equal(plus.status, 'active');
});
