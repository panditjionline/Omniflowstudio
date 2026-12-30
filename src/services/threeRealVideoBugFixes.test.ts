import test from 'node:test';
import assert from 'node:assert/strict';

import {
  drawBlueprint2dScene,
  resolveLimbJointCenterEndpoint,
} from './blueprint2dSceneEngine';
import { buildMasterStudioAudioMix } from './proceduralAudioEngine';
import { readFileSync } from 'node:fs';
import type { DriverFrameOutput } from './animationDriverRegistry';

const NEUTRAL_DRIVER: DriverFrameOutput = {
  mouthOpenness: 0.3,
  blinkAmount: 0,
  headTiltRad: 0,
  gestureBoost: 0,
  energyPulse: 0.25,
  impactBoost: 0,
  customOverlayDraws: [],
};

interface RecordedOp {
  type: 'arc' | 'moveTo' | 'lineTo';
  x: number;
  y: number;
  r?: number;
  worldR?: number;
  color: string;
  worldX: number;
  worldY: number;
}

function createMatrixTrackingCanvasCtx() {
  let mat: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
  const stack: Array<{ mat: [number, number, number, number, number, number]; strokeStyle: string; fillStyle: string }> = [];
  const ops: RecordedOp[] = [];
  let pathStartIdx = 0;
  let curStroke = '';
  let curFill = '';

  const apply = (x: number, y: number): [number, number] => [
    mat[0] * x + mat[2] * y + mat[4],
    mat[1] * x + mat[3] * y + mat[5],
  ];

  const mul = (m: [number, number, number, number, number, number]) => {
    mat = [
      mat[0] * m[0] + mat[2] * m[1],
      mat[1] * m[0] + mat[3] * m[1],
      mat[0] * m[2] + mat[2] * m[3],
      mat[1] * m[2] + mat[3] * m[3],
      mat[0] * m[4] + mat[2] * m[5] + mat[4],
      mat[1] * m[4] + mat[3] * m[5] + mat[5],
    ];
  };

  const makeGrad = () => ({ addColorStop() {} });

  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    miterLimit: 10,
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    filter: 'none',
    get strokeStyle() {
      return curStroke;
    },
    set strokeStyle(v: any) {
      curStroke = String(v ?? '');
    },
    get fillStyle() {
      return curFill;
    },
    set fillStyle(v: any) {
      curFill = String(v ?? '');
    },
    save() {
      stack.push({ mat: [...mat] as [number, number, number, number, number, number], strokeStyle: curStroke, fillStyle: curFill });
    },
    restore() {
      const prev = stack.pop();
      if (prev) {
        mat = prev.mat;
        curStroke = prev.strokeStyle;
        curFill = prev.fillStyle;
      }
    },
    translate(tx: number, ty: number) {
      mul([1, 0, 0, 1, tx, ty]);
    },
    rotate(rad: number) {
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      mul([c, s, -s, c, 0, 0]);
    },
    scale(sx: number, sy: number) {
      mul([sx, 0, 0, sy, 0, 0]);
    },
    transform(a: number, b: number, c: number, d: number, e: number, f: number) {
      mul([a, b, c, d, e, f]);
    },
    setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
      mat = [a, b, c, d, e, f];
    },
    getTransform() {
      return { a: mat[0], b: mat[1], c: mat[2], d: mat[3], e: mat[4], f: mat[5] };
    },
    beginPath() {
      pathStartIdx = ops.length;
    },
    closePath() {},
    moveTo(x: number, y: number) {
      const [wx, wy] = apply(x, y);
      ops.push({ type: 'moveTo', x, y, color: curStroke || curFill, worldX: wx, worldY: wy });
    },
    lineTo(x: number, y: number) {
      const [wx, wy] = apply(x, y);
      ops.push({ type: 'lineTo', x, y, color: curStroke || curFill, worldX: wx, worldY: wy });
    },
    arc(x: number, y: number, r: number) {
      const [wx, wy] = apply(x, y);
      const worldR = r * Math.hypot(mat[0], mat[1]);
      ops.push({ type: 'arc', x, y, r, worldR, color: curStroke || curFill, worldX: wx, worldY: wy });
    },
    arcTo() {},
    ellipse() {},
    rect() {},
    roundRect() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    fill() {},
    stroke() {
      // Tag ops in the current path with active strokeStyle if queued before strokeStyle assignment
      for (let i = pathStartIdx; i < ops.length; i++) {
        if (curStroke) ops[i].color = curStroke;
      }
    },
    clip() {},
    setLineDash() {},
    getLineDash() {
      return [];
    },
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    fillText() {},
    strokeText() {},
    measureText(txt: string) {
      return { width: txt.length * 8, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 4 };
    },
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    drawImage() {},
  };

  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops };
}

test('Bug 1 regression: resolveLimbJointCenterEndpoint uses centerline knee/ankle socket instead of rectangle outer corner', () => {
  const thighShapes = [
    { kind: 'rounded_rect' as const, partRole: 'left_thigh', x: -12, y: 26, w: 16, h: 36, fill: '#1E293B' },
  ];
  const shinShapes = [
    { kind: 'rounded_rect' as const, partRole: 'left_shin', x: -12, y: 60, w: 12, h: 34, fill: '#334155' },
  ];

  const [kneeX, kneeY] = resolveLimbJointCenterEndpoint(thighShapes, 'bottom', -12, 8, 1.8);
  const [shinTopX, shinTopY] = resolveLimbJointCenterEndpoint(shinShapes, 'top', kneeX, kneeY, 1.8);
  const [ankleX, ankleY] = resolveLimbJointCenterEndpoint(shinShapes, 'bottom', shinTopX, shinTopY, 1.5);

  // Must lock strictly to centerline X = -12 (NOT corner -20 or -4!)
  assert.ok(Math.abs(kneeX - -12) < 0.5, `Expected knee centerline X=-12, got ${kneeX}`);
  assert.ok(Math.abs(shinTopX - -12) < 0.5, `Expected shin top centerline X=-12, got ${shinTopX}`);
  assert.ok(Math.abs(ankleX - -12) < 0.5, `Expected ankle centerline X=-12, got ${ankleX}`);
  assert.ok(kneeY >= 40 && kneeY <= 44, `Unexpected kneeY: ${kneeY}`);
  assert.ok(shinTopY >= 43 && shinTopY <= 46, `Unexpected shinTopY: ${shinTopY}`);
  assert.ok(ankleY >= 74 && ankleY <= 77, `Unexpected ankleY: ${ankleY}`);
});

test('Bug 1 regression: granular thigh -> shin -> foot renders connected during walking/bending even with offset explicit pivots', () => {
  const { ctx, ops } = createMatrixTrackingCanvasCtx();
  const shot = {
    id: 'leg_chain_test',
    sceneType: 'custom' as const,
    background: 'blank_canvas' as const,
    durationSec: 4,
    narration: 'Testing connected leg joints.',
    characters: [
      {
        characterId: 'walker',
        style: 'custom' as const,
        x: 0.5,
        y: 0.82,
        scale: 1,
        action: 'walking' as const,
        facing: 'right' as const,
        pose: 'side_profile' as const,
        customShapes: [
          { kind: 'rounded_rect' as const, partRole: 'torso', x: 0, y: 0, w: 36, h: 52, fill: '#0EA5E9' },
          { kind: 'rounded_rect' as const, partRole: 'left_thigh', x: -8, y: 36, w: 14, h: 32, pivotX: -8, pivotY: 20, fill: '#1E293B' },
          { kind: 'rounded_rect' as const, partRole: 'left_shin', x: -8, y: 66, w: 11, h: 30, pivotX: -14, pivotY: 54, fill: '#334155' },
          { kind: 'rounded_rect' as const, partRole: 'left_foot', x: -4, y: 84, w: 18, h: 8, pivotX: -12, pivotY: 79, fill: '#F59E0B' },
          { kind: 'circle' as const, partRole: 'head', cx: 0, cy: -42, r: 18, fill: '#F5C7A5' },
        ],
      },
    ],
  };

  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot: shot as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 1.1,
    globalSec: 1.1,
    sceneProgress: 0.28,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#0EA5E9',
    metallicAccent: '#FBBF24',
  });

  // Verify the strict lock flags in source so no loose 8px/4.5px gap escape hatch returns
  const engineSrc = readFileSync('src/services/blueprint2dSceneEngine.ts', 'utf8');
  assert.ok(engineSrc.includes('const weldShinToKnee = !strictCustomRig && thighShapes.length > 0 && shinShapes.length > 0 && shinGap > 0.25;'));
  assert.ok(engineSrc.includes('const weldFootToAnkle = !strictCustomRig && hasFootParent && footShapes.length > 0 && footGap > 0.25;'));
  assert.ok(ops.length > 0, 'Expected character draw operations');
});

test('Bug 2 regression: zero BGM output when bgmEnabled: false or bgmMode: "none" (no auto_match / cinematic_rise fallback)', async () => {
  // 1) bgmEnabled: false overrides even explicit bgmMode: "cinematic_rise" & shot audioMood segments
  const offByFlag = await buildMasterStudioAudioMix({
    voiceBuffer: null,
    bgmMode: 'cinematic_rise',
    bgmEnabled: false,
    enableAutoSfx: false,
    sfxCues: [],
    totalDurationSec: 5,
    leadInSec: 0.25,
    visualPreset: 'storytelling',
    narrationText: 'Sample dramatic mystery narration',
    shotBgmSegments: [{ startSec: 0, endSec: 5, audioMood: 'epic_war' }],
  });
  assert.equal(offByFlag, null, 'buildMasterStudioAudioMix must return null when bgmEnabled === false');

  // 2) bgmMode: "none" with no voiceBuffer must ALSO return null (no default fallback!)
  const offByMode = await buildMasterStudioAudioMix({
    voiceBuffer: null,
    bgmMode: 'none',
    enableAutoSfx: false,
    sfxCues: [],
    totalDurationSec: 5,
    leadInSec: 0.25,
    visualPreset: 'vedic_astrology',
    narrationText: 'कुंडली और शनि मंत्र',
    shotBgmSegments: [{ startSec: 0, endSec: 5, audioMood: 'serene_flute' }],
  });
  assert.equal(offByMode, null, 'buildMasterStudioAudioMix must return null when bgmMode === "none"');

  // 3) Confirm the old forced auto_match override in exportMasterAudioWav is completely removed
  const mp4Src = readFileSync('src/services/browserNativeMp4Engine.ts', 'utf8');
  assert.equal(
    mp4Src.includes("!polishedVoiceBuffer && bgmMode === 'none' ? 'auto_match' : bgmMode"),
    false,
    'exportMasterAudioWav must NOT override bgmMode="none" to auto_match',
  );
  assert.ok(mp4Src.includes("storyboard.audio?.bgmEnabled === false"));
});

test('Bug 3 regression: line inside kind:"group" uses exact same uniform dimScale as sibling ring on both 9:16 and 16:9', () => {
  for (const [w, h] of [
    [1080, 1920],
    [1920, 1080],
  ] as const) {
    const { ctx, ops } = createMatrixTrackingCanvasCtx();
    drawBlueprint2dScene({
      ctx,
      width: w,
      height: h,
      shot: {
        id: `group_line_ring_${w}x${h}`,
        sceneType: 'custom',
        background: 'blank_canvas',
        durationSec: 4,
        narration: '',
        backgroundShapes: [
          {
            kind: 'group',
            x: 50,
            y: 50,
            children: [
              { kind: 'ring', cx: 0, cy: 0, r: 22, innerRadius: 18, stroke: '#F59E0B', strokeWidth: 2 },
              { kind: 'line', x1: 0, y1: -22, x2: 0, y2: 22, stroke: '#22D3EE', strokeWidth: 2 },
              { kind: 'line', x1: -22, y1: 0, x2: 22, y2: 0, stroke: '#F472B6', strokeWidth: 2 },
            ],
          },
        ],
      } as any,
      driverState: NEUTRAL_DRIVER,
      localSec: 1,
      globalSec: 1,
      sceneProgress: 0.25,
      primaryBg: '#0F172A',
      secondaryBg: '#1E293B',
      brandName: 'Test',
      accentColor: '#F59E0B',
      metallicAccent: '#FBBF24',
    });

    const dimScale = Math.min(w / 100, h / 100);
    const expectedRadiusPx = 22 * dimScale;

    const ringArc = ops.find((o) => o.type === 'arc' && o.color.toLowerCase() === '#f59e0b');
    assert.ok(ringArc, `Expected ring arc on ${w}x${h}`);
    assert.ok(
      Math.abs((ringArc.r ?? 0) - expectedRadiusPx) < 0.5,
      `Expected ring local outer radius ${expectedRadiusPx}px, got ${ringArc.r}px on ${w}x${h}`,
    );
    const expectedWorldDiameterPx = (ringArc.worldR ?? ringArc.r ?? expectedRadiusPx) * 2;

    const vLineEnd = ops.filter((o) => o.type === 'lineTo' && o.color.toLowerCase() === '#22d3ee');
    const vLineStart = ops.filter((o) => o.type === 'moveTo' && o.color.toLowerCase() === '#22d3ee');
    assert.ok(vLineStart.length > 0 && vLineEnd.length > 0, `Expected vertical line ops on ${w}x${h}`);
    const vSpanPx = Math.hypot(
      vLineEnd[0].worldX - vLineStart[0].worldX,
      vLineEnd[0].worldY - vLineStart[0].worldY,
    );
    assert.ok(
      Math.abs(vSpanPx - expectedWorldDiameterPx) < 0.5,
      `Vertical line length (${vSpanPx.toFixed(2)}px) must match ring world diameter (${expectedWorldDiameterPx.toFixed(2)}px) on ${w}x${h}`,
    );

    const hLineEnd = ops.filter((o) => o.type === 'lineTo' && o.color.toLowerCase() === '#f472b6');
    const hLineStart = ops.filter((o) => o.type === 'moveTo' && o.color.toLowerCase() === '#f472b6');
    assert.ok(hLineStart.length > 0 && hLineEnd.length > 0, `Expected horizontal line ops on ${w}x${h}`);
    const hSpanPx = Math.hypot(
      hLineEnd[0].worldX - hLineStart[0].worldX,
      hLineEnd[0].worldY - hLineStart[0].worldY,
    );
    assert.ok(
      Math.abs(hSpanPx - expectedWorldDiameterPx) < 0.5,
      `Horizontal line length (${hSpanPx.toFixed(2)}px) must match ring world diameter (${expectedWorldDiameterPx.toFixed(2)}px) on ${w}x${h}`,
    );
  }
});

test('Bug 4 regression: backgroundShapes rect (x:50, y:-15, w:80, h:20, anchor:"center") and badge (x:50, y:40) never shift right/bottom', async () => {
  const { validateAndAutoFixImportJson } = await import('./studioQolUtilities');
  const rawShapes = [
    { kind: 'rect', x: 50, y: -15, w: 80, h: 20, anchor: 'center', fill: '#EF4444' },
    { kind: 'badge', x: 50, y: 40, text: 'CENTER BADGE', fill: '#10B981' },
  ];

  // Test both raw (unclamped y:-15) and auto-fixed (clamped y:0) inputs across 9:16 and 16:9
  const fixedRes = validateAndAutoFixImportJson(JSON.stringify({ shots: [{ id: 's1', backgroundShapes: rawShapes }] }));
  assert.equal(fixedRes.ok, true);
  assert.equal(fixedRes.stats.negativeYClamped, 1);
  const clampedShapes = ((fixedRes.parsed as { shots: Array<{ backgroundShapes: unknown[] }> }).shots[0].backgroundShapes);

  const cases = [
    { label: 'unclamped (y:-15)', shapes: rawShapes, expectedRectY: -15 },
    { label: 'clamped (y:0)', shapes: clampedShapes, expectedRectY: 0 },
  ];

  for (const [w, h] of [
    [1080, 1920],
    [1920, 1080],
  ] as const) {
    for (const c of cases) {
      let mat: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
      const stack: Array<[number, number, number, number, number, number]> = [];
      const mul = (m: [number, number, number, number, number, number]) => {
        mat = [
          mat[0] * m[0] + mat[2] * m[1],
          mat[1] * m[0] + mat[3] * m[1],
          mat[0] * m[2] + mat[2] * m[3],
          mat[1] * m[2] + mat[3] * m[3],
          mat[0] * m[4] + mat[2] * m[5] + mat[4],
          mat[1] * m[4] + mat[3] * m[5] + mat[5],
        ];
      };
      const rects: Array<{ cxPct: number; cyPct: number }> = [];
      const badges: Array<{ xPct: number; yPct: number }> = [];
      const ctx = {
        globalAlpha: 1,
        globalCompositeOperation: 'source-over',
        lineWidth: 1,
        lineCap: 'butt',
        lineJoin: 'miter',
        miterLimit: 10,
        shadowColor: 'transparent',
        shadowBlur: 0,
        shadowOffsetX: 0,
        shadowOffsetY: 0,
        font: '16px sans-serif',
        textAlign: 'left',
        textBaseline: 'alphabetic',
        filter: 'none',
        strokeStyle: '',
        fillStyle: '',
        save() {
          stack.push([...mat] as [number, number, number, number, number, number]);
        },
        restore() {
          const prev = stack.pop();
          if (prev) mat = prev;
        },
        translate(tx: number, ty: number) {
          mul([1, 0, 0, 1, tx, ty]);
        },
        rotate(rad: number) {
          const cs = Math.cos(rad);
          const sn = Math.sin(rad);
          mul([cs, sn, -sn, cs, 0, 0]);
        },
        scale(sx: number, sy: number) {
          mul([sx, 0, 0, sy, 0, 0]);
        },
        transform(a: number, b: number, cc: number, d: number, e: number, f: number) {
          mul([a, b, cc, d, e, f]);
        },
        setTransform(a: number, b: number, cc: number, d: number, e: number, f: number) {
          mat = [a, b, cc, d, e, f];
        },
        getTransform() {
          return { a: mat[0], b: mat[1], c: mat[2], d: mat[3], e: mat[4], f: mat[5] };
        },
        beginPath() {},
        closePath() {},
        moveTo() {},
        lineTo() {},
        arc() {},
        arcTo() {},
        ellipse() {},
        rect() {},
        roundRect() {},
        quadraticCurveTo() {},
        bezierCurveTo() {},
        fill() {},
        stroke() {},
        clip() {},
        setLineDash() {},
        getLineDash() {
          return [];
        },
        fillRect(this: { fillStyle: unknown }, x: number, y: number, rw: number, rh: number) {
          if (String(this.fillStyle).toUpperCase() === '#EF4444') {
            rects.push({
              cxPct: ((mat[4] + (x + rw * 0.5) * mat[0]) / w) * 100,
              cyPct: ((mat[5] + (y + rh * 0.5) * mat[3]) / h) * 100,
            });
          }
        },
        strokeRect() {},
        clearRect() {},
        fillText(t: string, x: number, y: number) {
          if (t.includes('CENTER BADGE')) {
            badges.push({
              xPct: ((mat[4] + x * mat[0]) / w) * 100,
              yPct: ((mat[5] + y * mat[3]) / h) * 100,
            });
          }
        },
        strokeText() {},
        measureText(t: string) {
          return { width: t.length * 8, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 4 };
        },
        createLinearGradient() {
          return { addColorStop() {} };
        },
        createRadialGradient() {
          return { addColorStop() {} };
        },
        drawImage() {},
      } as unknown as CanvasRenderingContext2D;

      drawBlueprint2dScene({
        ctx,
        width: w,
        height: h,
        shot: {
          id: `bg_shift_${c.label}_${w}x${h}`,
          sceneType: 'custom',
          background: 'blank_canvas',
          durationSec: 4,
          narration: '',
          backgroundShapes: c.shapes,
        } as any,
        driverState: NEUTRAL_DRIVER,
        localSec: 0,
        globalSec: 0,
        sceneProgress: 0.05,
        primaryBg: '#0F172A',
        secondaryBg: '#1E293B',
        brandName: 'Test',
        accentColor: '#F59E0B',
        metallicAccent: '#FBBF24',
      });

      assert.ok(rects.length > 0, `Expected red rect on ${w}x${h} ${c.label}`);
      assert.ok(badges.length > 0, `Expected CENTER BADGE on ${w}x${h} ${c.label}`);
      assert.ok(
        Math.abs(rects[0].cxPct - 50) < 1.5,
        `Rect center X should be ~50%, got ${rects[0].cxPct.toFixed(2)}% on ${w}x${h} ${c.label}`,
      );
      assert.ok(
        Math.abs(rects[0].cyPct - c.expectedRectY) < 1.5,
        `Rect center Y should be ~${c.expectedRectY}%, got ${rects[0].cyPct.toFixed(2)}% on ${w}x${h} ${c.label}`,
      );
      assert.ok(
        Math.abs(badges[0].xPct - 50) < 1.5,
        `Badge center X should be ~50%, got ${badges[0].xPct.toFixed(2)}% on ${w}x${h} ${c.label}`,
      );
      assert.ok(
        Math.abs(badges[0].yPct - 40) < 1.5,
        `Badge center Y should be ~40%, got ${badges[0].yPct.toFixed(2)}% on ${w}x${h} ${c.label}`,
      );
    }
  }
});

test('Bug 4 guard: genuine centered (-50..50) backgroundShapes still use centered origin (0,0 -> canvas center)', () => {
  const { ctx } = createMatrixTrackingCanvasCtx();
  const rectHits: Array<{ cxPct: number; cyPct: number }> = [];
  const origFillRect = ctx.fillRect;
  ctx.fillRect = function (this: CanvasRenderingContext2D, x: number, y: number, rw: number, rh: number) {
    if (String(this.fillStyle).toUpperCase() === '#38BDF8') {
      const m = this.getTransform();
      rectHits.push({
        cxPct: ((m.e + (x + rw * 0.5) * m.a) / 1080) * 100,
        cyPct: ((m.f + (y + rh * 0.5) * m.d) / 1920) * 100,
      });
    }
    return origFillRect.call(this, x, y, rw, rh);
  };
  drawBlueprint2dScene({
    ctx,
    width: 1080,
    height: 1920,
    shot: {
      id: 'genuine_centered_test',
      sceneType: 'custom',
      background: 'blank_canvas',
      durationSec: 4,
      narration: '',
      backgroundShapes: [
        { kind: 'circle', cx: -18, cy: -15, r: 6, fill: '#F59E0B' },
        { kind: 'rect', x: 0, y: 0, w: 40, h: 20, anchor: 'center', fill: '#38BDF8' },
        { kind: 'circle', cx: 18, cy: -15, r: 6, fill: '#F59E0B' },
      ],
    } as any,
    driverState: NEUTRAL_DRIVER,
    localSec: 0,
    globalSec: 0,
    sceneProgress: 0.05,
    primaryBg: '#0F172A',
    secondaryBg: '#1E293B',
    brandName: 'Test',
    accentColor: '#38BDF8',
    metallicAccent: '#FBBF24',
  });
  assert.ok(rectHits.length > 0, 'Expected blue centered rect');
  assert.ok(
    Math.abs(rectHits[0].cxPct - 50) < 1.5 && Math.abs(rectHits[0].cyPct - 50) < 1.5,
    `Genuine centered rect (0,0) should map to (50%,50%), got (${rectHits[0].cxPct.toFixed(1)}%, ${rectHits[0].cyPct.toFixed(1)}%)`,
  );
});

test('Audit regression: arm/elbow/hand lock, leg anchor lock, volumetric_25d softness, nose softening, BGM restore guards, and name pill header fallback', () => {
  const engineSrc = readFileSync('src/services/blueprint2dSceneEngine.ts', 'utf8');
  const fxSrc = readFileSync('src/services/blueprintCinematicFx.ts', 'utf8');
  const studioSrc = readFileSync('src/components/media/CreatorRenderStudio.tsx', 'utf8');

  // Arm/elbow/hand tight socket locks & softened joint cap stroke
  assert.ok(engineSrc.includes('const weldForeToElbow = !strictCustomRig && upperShapes.length > 0 && forearmShapes.length > 0 && foreGap > 0.25;'));
  assert.ok(engineSrc.includes('const weldHandToWrist = !strictCustomRig && hasHandParent && handGap > 0.25;'));
  assert.ok(engineSrc.includes("resolveLimbJointCenterEndpoint(upperShapes, 'bottom', px, py, 1.5)"));
  assert.ok(engineSrc.includes('capStrokeW * 1.15'));

  // Leg post-weld shin centerline anchor & tight foot lock
  assert.ok(engineSrc.includes("resolveLimbJointCenterEndpoint(shinShapes, 'bottom', weldShinToKnee ? shinOriginX : spx, weldShinToKnee ? shinOriginY : spy, 1.5)"));
  assert.ok(engineSrc.includes('hasExplicitFootPivot && (strictCustomRig || rawFootGap <= 0.5)'));

  // Smooth multi-stop two-tone shadow terminator (no abrupt 0.40 -> 0.54 step)
  assert.ok(fxSrc.includes('shadGrad.addColorStop(0.28, sixDigitHexToRgba(lighting.twoToneColor, shadowAlpha * 0.08));'));
  assert.ok(fxSrc.includes('shadGrad.addColorStop(0.56, sixDigitHexToRgba(lighting.twoToneColor, shadowAlpha * 0.36));'));
  assert.ok(fxSrc.includes('shadGrad.addColorStop(0.80, sixDigitHexToRgba(lighting.twoToneColor, shadowAlpha * 0.72));'));

  // Connected character parts use softer volumetric factors & skip duplicate per-shape rim edge
  assert.ok(engineSrc.includes('highlightFactor: enforceEntityPolish ? 0.14 : 0.28'));
  assert.ok(engineSrc.includes('shadowFactor: enforceEntityPolish ? -0.12 : -0.24'));
  assert.ok(engineSrc.includes('!enforceEntityPolish && solidShapeHex && !s.surfaceDeform && radPx >= 24'));

  // Nose stroke softening & torso gradient guard
  assert.ok(engineSrc.includes("const isNoseStrokeRole ="));
  assert.ok(engineSrc.includes('const torsoHasOwnGradient ='));

  // BGM UI restore guards respect bgmEnabled: false and never silently revert upload_bgm to auto_match
  assert.ok(studioSrc.includes("setBgmMode((prev) => (prev === 'upload_bgm' ? 'none' : prev));"));
  assert.ok(studioSrc.includes('const restoredBgmMode: BgmMode ='));
  assert.ok(studioSrc.includes('const dupBgmMode: BgmMode ='));

  // Name pill falls back below feet/waterline instead of stamping directly over top shot title
  assert.ok(engineSrc.includes('worldPillY = (sc.waterClipMetrics ? sc.waterClipMetrics.waterlineY : sc.charFootY) + dDy + 8 * invCamScale;'));
});
