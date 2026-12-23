import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveSkyLightPalette, withAlpha } from './blueprintCinematicFx';
import { drawBlueprint2dScene, type Blueprint2dRenderParams } from './blueprint2dSceneEngine';
import type { DriverFrameOutput } from './animationDriverRegistry';

const VALID_CSS_COLOR_RE =
  /^(#[0-9a-fA-F]{3,4}|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{8}|rgba?\(\s*\d+(?:\.\d+)?\s*,\s*\d+(?:\.\d+)?\s*,\s*\d+(?:\.\d+)?(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)|transparent)$/;

const NEUTRAL_DRIVER: DriverFrameOutput = {
  mouthOpenness: 0.3,
  blinkAmount: 0,
  headTiltRad: 0,
  gestureBoost: 0,
  energyPulse: 0.4,
  impactBoost: 0,
  customOverlayDraws: [],
};

function makeStrictGradientSpyCtx() {
  const stops: Array<{ offset: number; color: string }> = [];
  const makeGrad = () => ({
    addColorStop(offset: number, color: string) {
      assert.equal(typeof color, 'string', `addColorStop color must be string, got ${typeof color}`);
      assert.ok(
        VALID_CSS_COLOR_RE.test(color.trim()),
        `Invalid CanvasGradient color stop passed to addColorStop: ${JSON.stringify(color)}`,
      );
      assert.ok(
        !/\)\s*[0-9a-fA-F]{2}$/i.test(color.trim()),
        `Malformed rgb()/rgba() + hex suffix detected: ${JSON.stringify(color)}`,
      );
      stops.push({ offset, color });
    },
  });

  const noop = () => {};
  const ctx = {
    fillStyle: '#000',
    strokeStyle: '#000',
    globalAlpha: 1,
    font: '16px sans-serif',
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    textAlign: 'center',
    textBaseline: 'middle',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    filter: 'none',
    save: noop,
    restore: noop,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    setTransform: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    transform: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    clip: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    arcTo: noop,
    roundRect: noop,
    ellipse: noop,
    rect: noop,
    fill: noop,
    stroke: noop,
    fillText: noop,
    strokeText: noop,
    measureText: (t: string) => ({ width: t.length * 8 }),
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    setLineDash: noop,
    drawImage: noop,
  };

  return { ctx: ctx as unknown as CanvasRenderingContext2D, stops };
}

test('withAlpha parses hex, rgb, rgba, transparent, and safely falls back on invalid input', () => {
  assert.equal(withAlpha('#F80', 0.5), 'rgba(255, 136, 0, 0.5)');
  assert.equal(withAlpha('#F80C', 0.25), 'rgba(255, 136, 0, 0.25)');
  assert.equal(withAlpha('#e4a283', 0.173), 'rgba(228, 162, 131, 0.173)');
  assert.equal(withAlpha('#e4a28388', 0.2), 'rgba(228, 162, 131, 0.2)');
  assert.equal(withAlpha('rgb(228, 162, 131)', 0.173), 'rgba(228, 162, 131, 0.173)');
  assert.equal(withAlpha('rgba(228, 162, 131, 0.9)', 0.4), 'rgba(228, 162, 131, 0.4)');
  assert.equal(withAlpha('rgba(0,0,0,0)', 0), 'rgba(0, 0, 0, 0)');
  assert.equal(withAlpha('transparent', 0.5), 'rgba(0, 0, 0, 0)');
  assert.equal(withAlpha('rgb(228, 162, 131)', 2), 'rgba(228, 162, 131, 1)');
  assert.equal(withAlpha('rgb(228, 162, 131)', -1), 'rgba(228, 162, 131, 0)');
  assert.equal(withAlpha('not-a-color', 0.3), 'rgba(255, 255, 255, 0.3)');
  assert.equal(withAlpha('', 0.3), 'rgba(255, 255, 255, 0.3)');
  assert.equal(withAlpha('rgb(228, 162, 131)2c', 0.2), 'rgba(255, 255, 255, 0.2)');
});

test('drawBlueprint2dScene with divine_aura, rgb() rim/accent colors, and luminous props emits only valid addColorStop colors', () => {
  const backgrounds = ['minimal_studio', 'abstract_glow', 'cosmos', 'blank_canvas'] as const;
  for (const background of backgrounds) {
    const { ctx, stops } = makeStrictGradientSpyCtx();
    drawBlueprint2dScene({
      ctx,
      width: 1080,
      height: 1920,
      globalSec: 1.5,
      localSec: 1.0,
      sceneProgress: 0.4,
      driverState: NEUTRAL_DRIVER,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      accentColor: 'rgb(228, 162, 131)',
      metallicAccent: 'rgba(251, 191, 36, 0.9)',
      shot: {
        shotId: `test-grad-${background}`,
        sceneType: 'cartoon_story',
        background,
        renderMode: 'volumetric_25d',
        canvasGradient: {
          type: 'linear',
          stops: [
            { offset: 0, color: '#1A102F' },
            { offset: 0.65, color: '#C9613B' },
            { offset: 1, color: '#2B1420' },
          ],
        },
        characters: [
          {
            id: 'hero',
            name: 'Hero',
            role: 'educator',
            style: 'illustrated',
            action: 'talking',
            isSpeaking: true,
            ambientEffect: 'divine_aura',
            x: 0.5,
            y: 0.72,
            scale: 1,
          },
        ],
        props: [
          {
            id: 'saturn_prop',
            type: 'kundali_wheel',
            label: 'शनि',
            x: 0.28,
            y: 0.36,
            size: 140,
            floating: true,
            color: 'rgba(0,0,0,0)',
          },
          {
            id: 'badge_prop',
            type: 'vedic_badge',
            label: 'सूर्य',
            x: 0.72,
            y: 0.36,
            size: 120,
            floating: true,
            color: 'rgb(228, 162, 131)',
          },
        ],
      } as unknown as Blueprint2dRenderParams['shot'],
    });
    assert.ok(stops.length > 0, `expected gradient stops recorded for ${background}`);
  }
});

test('deriveSkyLightPalette returns #RRGGBB hex for dominantLightColor instead of rgb(...)', () => {
  const warm = deriveSkyLightPalette(
    {
      stops: [
        { offset: 0, color: '#1A102F' },
        { offset: 0.65, color: '#C9613B' },
        { offset: 1, color: '#2B1420' },
      ],
    },
    '#F59E0B',
    false,
  );
  assert.match(warm.dominantLightColor, /^#[0-9a-f]{6}$/i);

  const cool = deriveSkyLightPalette(
    {
      stops: [
        { offset: 0, color: '#0F172A' },
        { offset: 0.7, color: '#334155' },
        { offset: 1, color: '#020617' },
      ],
    },
    '#93C5FD',
    false,
  );
  assert.match(cool.dominantLightColor, /^#[0-9a-f]{6}$/i);
});

