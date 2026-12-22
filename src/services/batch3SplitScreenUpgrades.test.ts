import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSplitScreenPanelShots,
  buildVerticalSplitPanelShots,
  computeSplitScreenPanelRects,
  drawBlueprint2dScene,
} from './blueprint2dSceneEngine';
import type { BlueprintShotSpec } from './mp4DirectorService';

const testBaseDriver = {
  mouthOpenness: 0.28,
  viseme: 'aa' as const,
  blinkAmount: 0,
  headTiltRad: 0,
  energyPulse: 0.25,
  gestureBoost: 0,
  impactBoost: 0,
  customOverlayDraws: [],
};

const testScenePalette = {
  primaryBg: '#0F172A',
  secondaryBg: '#1E293B',
  accentColor: '#F59E0B',
  metallicAccent: '#FDE68A',
};

function createSplitRecordingCtx() {
  let saveDepth = 0;
  let minSaveDepth = 0;
  const stack: Array<{ tx: number; ty: number; alpha: number; fillStyle: unknown; clipRect: { x: number; y: number; w: number; h: number } | null }> = [];
  let currentTx = 0;
  let currentTy = 0;
  let currentClip: { x: number; y: number; w: number; h: number } | null = null;
  let lastRect: { x: number; y: number; w: number; h: number } | null = null;

  const panelClips: Array<{ x: number; y: number; w: number; h: number }> = [];
  const drawnTexts: Array<{
    text: string;
    screenX: number;
    screenY: number;
    clipRect: { x: number; y: number; w: number; h: number } | null;
  }> = [];
  const drawnFillRects: Array<{
    screenX: number;
    screenY: number;
    w: number;
    h: number;
    clipRect: { x: number; y: number; w: number; h: number } | null;
  }> = [];

  const noop = () => {};
  const ctxObj: any = {
    canvas: { width: 1080, height: 1920, getContext: () => ctxObj },
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: currentTx, f: currentTy }),
    setTransform: noop,
    save: () => {
      saveDepth++;
      stack.push({
        tx: currentTx,
        ty: currentTy,
        alpha: ctxObj.globalAlpha,
        fillStyle: ctxObj.fillStyle,
        clipRect: currentClip,
      });
    },
    restore: () => {
      saveDepth--;
      if (saveDepth < minSaveDepth) minSaveDepth = saveDepth;
      const prev = stack.pop();
      if (prev) {
        currentTx = prev.tx;
        currentTy = prev.ty;
        ctxObj.globalAlpha = prev.alpha;
        ctxObj.fillStyle = prev.fillStyle;
        currentClip = prev.clipRect;
      }
    },
    clearRect: noop,
    fillRect: (x: number, y: number, w: number, h: number) => {
      drawnFillRects.push({
        screenX: currentTx + x,
        screenY: currentTy + y,
        w,
        h,
        clipRect: currentClip,
      });
    },
    strokeRect: noop,
    beginPath: () => {
      lastRect = null;
    },
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: (x: number, y: number, w: number, h: number) => {
      lastRect = { x: currentTx + x, y: currentTy + y, w, h };
    },
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    fill: noop,
    stroke: noop,
    clip: () => {
      if (lastRect) {
        currentClip = lastRect;
        panelClips.push(lastRect);
      }
    },
    translate: (dx: number, dy: number) => {
      currentTx += dx;
      currentTy += dy;
    },
    scale: noop,
    rotate: noop,
    transform: noop,
    fillText: (text: string, x: number, y: number) => {
      drawnTexts.push({
        text: String(text),
        screenX: currentTx + x,
        screenY: currentTy + y,
        clipRect: currentClip,
      });
    },
    strokeText: noop,
    measureText: (t: string) => ({ width: String(t).length * 9 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    setLineDash: noop,
    drawImage: noop,
    imageSmoothingEnabled: true,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    fillStyle: '#000',
    strokeStyle: '#000',
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
  };

  return {
    ctx: ctxObj as CanvasRenderingContext2D,
    getStats: () => ({ saveDepth, minSaveDepth, panelClips, drawnTexts, drawnFillRects }),
  };
}

test('Horizontal splitScreen without explicit panels[] auto-partitions shared-floor characters, props, attached sockets, and dialogueTurns', () => {
  const shot: BlueprintShotSpec = {
    sceneType: 'cartoon_story',
    narration: 'Dawn training versus midnight reflection.',
    durationSec: 5,
    splitScreen: {
      layout: 'horizontal',
    },
    characters: [
      { id: 'arjun', name: 'Arjun', role: 'educator', x: 0.25, y: 0.78 },
      { id: 'karna', name: 'Karna', role: 'seeker', x: 0.75, y: 0.78 },
    ],
    props: [
      { id: 'bow_arjun', propId: 'bow_arjun', type: 'bow', attachTo: { characterId: 'arjun', socket: 'rightHandSocket' }, x: 0.78 },
      { id: 'trophy_karna', propId: 'trophy_karna', type: 'trophy', x: 0.76, y: 0.48 },
    ],
    dialogueTurns: [
      { speakerCharacterId: 'arjun', text: 'Focus with calm breath.' },
      { speakerCharacterId: 'karna', text: 'Victory demands resolve.' },
    ],
  };

  const panels = buildSplitScreenPanelShots(shot, 'horizontal', 2);
  assert.equal(panels.length, 2);

  // Row 0 receives ONLY Arjun + his attached bow + his dialogueTurn
  assert.deepEqual(
    panels[0].characters?.map((c) => c.id),
    ['arjun'],
    'Row 0 must only receive Arjun instead of cloning both characters',
  );
  assert.deepEqual(
    panels[0].props?.map((p) => p.id),
    ['bow_arjun'],
    'Row 0 must keep Arjun-attached prop even when prop raw x >= 0.5',
  );
  assert.deepEqual(
    panels[0].dialogueTurns?.map((t) => t.speakerCharacterId),
    ['arjun'],
  );

  // Row 1 receives ONLY Karna + trophy + his dialogueTurn
  assert.deepEqual(
    panels[1].characters?.map((c) => c.id),
    ['karna'],
    'Row 1 must only receive Karna instead of cloning both characters',
  );
  assert.deepEqual(
    panels[1].props?.map((p) => p.id),
    ['trophy_karna'],
  );
  assert.deepEqual(
    panels[1].dialogueTurns?.map((t) => t.speakerCharacterId),
    ['karna'],
  );
});

test('Horizontal 3-row splitScreen auto-partitions explicit upper/mid/lower vertical bands cleanly', () => {
  const shot: BlueprintShotSpec = {
    narration: 'Three eras across top, middle, and bottom bands.',
    durationSec: 6,
    splitScreen: {
      layout: 'horizontal',
      panels: [{ title: 'Morning' }, { title: 'Noon' }, { title: 'Night' }],
    },
    characters: [
      { id: 'c_top', name: 'Child', role: 'student', x: 0.5, y: 0.16 },
      { id: 'c_mid', name: 'Youth', role: 'educator', x: 0.5, y: 0.50 },
      { id: 'c_bot', name: 'Elder', role: 'sage', x: 0.5, y: 0.84 },
    ],
    props: [
      { id: 'p_top', type: 'lotus', x: 0.25, y: 0.15 },
      { id: 'p_mid', type: 'book', x: 0.25, y: 0.50 },
      { id: 'p_bot', type: 'diya', x: 0.25, y: 0.85 },
    ],
  };

  const panels = buildSplitScreenPanelShots(shot, 'horizontal', 3);
  assert.equal(panels.length, 3);
  assert.deepEqual(panels[0].characters?.map((c) => c.id), ['c_top']);
  assert.deepEqual(panels[1].characters?.map((c) => c.id), ['c_mid']);
  assert.deepEqual(panels[2].characters?.map((c) => c.id), ['c_bot']);
  assert.deepEqual(panels[0].props?.map((p) => p.id), ['p_top']);
  assert.deepEqual(panels[1].props?.map((p) => p.id), ['p_mid']);
  assert.deepEqual(panels[2].props?.map((p) => p.id), ['p_bot']);
});

test('Grid 2x2 splitScreen without explicit panels[] auto-partitions 4 actors & 4 props into [TL, TR, BL, BR] for both shared-floor and 2D coordinates', () => {
  const sharedFloorGrid: BlueprintShotSpec = {
    narration: 'Four distinct heroes on one shared floor.',
    durationSec: 5,
    splitScreen: { layout: 'grid' },
    characters: [
      { id: 'h1', name: 'North', role: 'educator', x: 0.15, y: 0.80 },
      { id: 'h2', name: 'East', role: 'seeker', x: 0.38, y: 0.80 },
      { id: 'h3', name: 'South', role: 'sage', x: 0.62, y: 0.80 },
      { id: 'h4', name: 'West', role: 'narrator', x: 0.85, y: 0.80 },
    ],
    props: [
      { id: 'pr1', type: 'book', x: 0.16, y: 0.45 },
      { id: 'pr2', type: 'clock', x: 0.39, y: 0.45 },
      { id: 'pr3', type: 'diya', x: 0.63, y: 0.45 },
      { id: 'pr4', type: 'trophy', x: 0.86, y: 0.45 },
    ],
  };

  const gridPanels = buildSplitScreenPanelShots(sharedFloorGrid, 'grid', 4);
  assert.equal(gridPanels.length, 4);
  assert.deepEqual(
    gridPanels.map((p) => p.characters?.map((c) => c.id)),
    [['h1'], ['h2'], ['h3'], ['h4']],
  );
  assert.deepEqual(
    gridPanels.map((p) => p.props?.map((pr) => pr.id)),
    [['pr1'], ['pr2'], ['pr3'], ['pr4']],
  );
  for (let i = 0; i < 4; i++) {
    assert.equal(gridPanels[i].characters?.[0].x, 0.5, `Grid quadrant ${i} character should center nicely`);
  }

  // Also test explicit 2D quadrant coordinates
  const explicit2dGrid: BlueprintShotSpec = {
    narration: 'Four explicit 2D quadrants.',
    durationSec: 4,
    splitScreen: { layout: 'grid' },
    characters: [
      { id: 'tl', name: 'TL', role: 'educator', x: 0.25, y: 0.25 },
      { id: 'tr', name: 'TR', role: 'seeker', x: 0.75, y: 0.25 },
      { id: 'bl', name: 'BL', role: 'sage', x: 0.25, y: 0.75 },
      { id: 'br', name: 'BR', role: 'narrator', x: 0.75, y: 0.75 },
    ],
  };
  const grid2dPanels = buildSplitScreenPanelShots(explicit2dGrid, 'grid', 4);
  assert.deepEqual(
    grid2dPanels.map((p) => p.characters?.map((c) => c.id)),
    [['tl'], ['tr'], ['bl'], ['br']],
  );
});

test('Explicit splitScreen.panels[].characters / props overrides are preserved untouched while vertical helper remains 100% compatible', () => {
  const shot: BlueprintShotSpec = {
    narration: 'Mixed authored + auto panels.',
    durationSec: 4,
    splitScreen: {
      layout: 'horizontal',
      panels: [
        {
          title: 'Custom Top',
          characters: [{ id: 'custom_top', name: 'Custom Top', role: 'educator', x: 0.5 }],
        },
        {
          title: 'Auto Bottom',
        },
      ],
    },
    characters: [
      { id: 'a1', name: 'A1', role: 'seeker', x: 0.25, y: 0.78 },
      { id: 'a2', name: 'A2', role: 'sage', x: 0.75, y: 0.78 },
    ],
  };

  const panels = buildSplitScreenPanelShots(shot, 'horizontal', 2);
  assert.deepEqual(panels[0].characters?.map((c) => c.id), ['custom_top']);
  assert.deepEqual(panels[1].characters?.map((c) => c.id), ['a2']);

  const [v0, v1] = buildVerticalSplitPanelShots({
    ...shot,
    splitScreen: { layout: 'vertical' },
  });
  assert.deepEqual(v0.characters?.map((c) => c.id), ['a1']);
  assert.deepEqual(v1.characters?.map((c) => c.id), ['a2']);
});

test('drawBlueprint2dScene clips every horizontal & grid cell strictly to its bounds across 9:16, 16:9, 1:1, and 4:5 with safe HUD/caption margins and zero scene cloning', () => {
  const viewports: Array<{ label: string; w: number; h: number }> = [
    { label: '9:16', w: 1080, h: 1920 },
    { label: '16:9', w: 1920, h: 1080 },
    { label: '1:1', w: 1080, h: 1080 },
    { label: '4:5', w: 1080, h: 1350 },
  ];

  const layouts: Array<{ layout: 'horizontal' | 'grid'; count: number }> = [
    { layout: 'horizontal', count: 2 },
    { layout: 'grid', count: 4 },
  ];

  for (const vp of viewports) {
    for (const { layout, count } of layouts) {
      const { ctx, getStats } = createSplitRecordingCtx();
      ctx.canvas.width = vp.w;
      ctx.canvas.height = vp.h;

      const chars =
        layout === 'horizontal'
          ? [
              { id: 'c_row0', name: 'AlphaRow', role: 'educator' as const, style: 'illustrated' as const, x: 0.28, y: 0.78 },
              { id: 'c_row1', name: 'BetaRow', role: 'seeker' as const, style: 'illustrated' as const, x: 0.72, y: 0.78 },
            ]
          : [
              { id: 'c_q0', name: 'QuadOne', role: 'educator' as const, style: 'illustrated' as const, x: 0.16, y: 0.78 },
              { id: 'c_q1', name: 'QuadTwo', role: 'seeker' as const, style: 'illustrated' as const, x: 0.38, y: 0.78 },
              { id: 'c_q2', name: 'QuadThree', role: 'sage' as const, style: 'illustrated' as const, x: 0.62, y: 0.78 },
              { id: 'c_q3', name: 'QuadFour', role: 'narrator' as const, style: 'illustrated' as const, x: 0.84, y: 0.78 },
            ];

      const shot: BlueprintShotSpec = {
        sceneType: 'cartoon_story',
        title: 'Split Comparison',
        badge: 'LIVE',
        narration: 'Testing multi-aspect split screen bounds.',
        durationSec: 5,
        splitScreen: {
          layout,
          panels:
            layout === 'horizontal'
              ? [{ title: 'Top Cell' }, { title: 'Bottom Cell' }]
              : [{ title: 'Q1' }, { title: 'Q2' }, { title: 'Q3' }, { title: 'Q4' }],
        },
        characters: chars,
      };

      drawBlueprint2dScene({
        ctx,
        width: vp.w,
        height: vp.h,
        shot,
        driverState: testBaseDriver,
        globalSec: 1.5,
        localSec: 1.5,
        sceneProgress: 0.3,
        ...testScenePalette,
        brandName: 'OmniFlow',
      });

      const stats = getStats();
      assert.equal(stats.saveDepth, 0, `${vp.label} ${layout} must balance save/restore cleanly`);
      assert.ok(stats.minSaveDepth >= 0, `${vp.label} ${layout} must never underflow restore()`);

      const expected = computeSplitScreenPanelRects(layout, vp.w, vp.h, count);
      for (const expectedRect of expected.rects) {
        const hasMatchingClip = stats.panelClips.some(
          (c) =>
            Math.abs(c.x - expectedRect.x) < 1 &&
            Math.abs(c.y - expectedRect.y) < 1 &&
            Math.abs(c.w - expectedRect.w) < 1 &&
            Math.abs(c.h - expectedRect.h) < 1,
        );
        assert.ok(
          hasMatchingClip,
          `${vp.label} ${layout} missing exact clip rect (${expectedRect.x},${expectedRect.y},${expectedRect.w}x${expectedRect.h})`,
        );
      }

      // Verify each character's name pill renders ONLY ONCE (zero scene cloning across cells!)
      // and stays strictly inside its cell clip AND above the global caption bar (`<= 0.775 * vp.h`).
      for (const ch of chars) {
        const matches = stats.drawnTexts.filter((t) => t.text === ch.name);
        assert.equal(
          matches.length,
          1,
          `${vp.label} ${layout} name pill "${ch.name}" should appear once across cells, got ${matches.length}`,
        );
        const pill = matches[0];
        assert.ok(pill.clipRect, `${vp.label} ${layout} "${ch.name}" must draw inside an active clip rect`);
        assert.ok(
          pill.screenX >= pill.clipRect!.x && pill.screenX <= pill.clipRect!.x + pill.clipRect!.w,
          `${vp.label} ${layout} "${ch.name}" x=${pill.screenX} outside cell [${pill.clipRect!.x}..${pill.clipRect!.x + pill.clipRect!.w}]`,
        );
        assert.ok(
          pill.screenY >= pill.clipRect!.y && pill.screenY <= pill.clipRect!.y + pill.clipRect!.h,
          `${vp.label} ${layout} "${ch.name}" y=${pill.screenY} outside cell [${pill.clipRect!.y}..${pill.clipRect!.y + pill.clipRect!.h}]`,
        );
        assert.ok(
          pill.screenY <= vp.h * 0.775,
          `${vp.label} ${layout} "${ch.name}" y=${pill.screenY} intruded into bottom caption band (>${vp.h * 0.775})`,
        );
      }
    }
  }
});
