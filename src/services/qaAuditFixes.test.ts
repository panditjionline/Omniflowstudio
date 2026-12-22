import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBlueprintAssetLibraryShots, sanitizeBlueprintShotSpec } from './blueprintContractSanitizer';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';
import { validateAndRepairStoryboardJson } from './mp4DirectorService';
import { compileTimedStoryboard } from './browserNativeMp4Engine';
import { drawBlueprint2dScene } from './blueprint2dSceneEngine';
import { DEFAULT_BRAND_PROFILE } from '../data/creatorPresets';
import { trackEvent } from './analytics';
import { readFileSync } from 'node:fs';

test('resolveBlueprintAssetLibraryShots keeps shot-level backgroundShapes (including tail polygon) over overflow asset shapes', () => {
  const libShapes = Array.from({ length: 5 }, (_, i) => ({
    kind: 'circle' as const,
    cx: 10 + i,
    cy: 10,
    r: 2,
    fill: '#ffffff',
  }));
  const shotShapes = [
    ...Array.from({ length: 599 }, (_, i) => ({
      kind: 'circle' as const,
      cx: (i % 10) * 10,
      cy: 50,
      r: 1,
      fill: '#fde68a',
    })),
    {
      kind: 'polygon' as const,
      points: [
        [20, 20],
        [40, 20],
        [30, 40],
      ] as [number, number][],
      fill: '#1e293b',
    },
  ];
  const resolved = resolveBlueprintAssetLibraryShots(
    [
      {
        narration: 'Test shot',
        durationSec: 5,
        background: 'blank_canvas',
        backgroundAssetRef: 'stage',
        backgroundShapes: shotShapes,
      },
    ],
    {
      backgrounds: {
        stage: { backgroundShapes: libShapes },
      },
    },
  );
  const out = resolved[0].backgroundShapes || [];
  assert.equal(out.length, 600);
  assert.equal(out.some((s) => s.kind === 'polygon'), true);
});

test('validateAndRepairStoryboardJson preserves speechCadence & masteringCurve, fixes bgm conflict, warns on upload_bgm, and suppresses v4 legacy warnings', () => {
  const json = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'QA Check',
    language: 'hi',
    format: { aspectRatio: '9:16' },
    audio: {
      voiceMode: 'hi_madhur_male',
      speechCadence: 1.15,
      masteringCurve: 'transparent_broadcast_14lufs',
      bgmEnabled: true,
      bgmMode: 'none',
      cinemaSfx: true,
    },
    shots: [
      {
        narration: 'हर नया कदम आगे ले जाता है।',
        durationSec: 4,
        background: 'blank_canvas',
        transition: 'whip_pan',
      },
    ],
  });

  const rep = validateAndRepairStoryboardJson(json, DEFAULT_BRAND_PROFILE, {
    aspectRatio: '9:16',
    autoFixEnabled: true,
  });
  assert.equal(rep.ok, true);
  assert.equal(rep.normalized.audio?.bgmEnabled, false);
  assert.equal(rep.normalized.audio?.bgmMode, 'none');
  assert.equal(rep.normalized.audio?.speechCadence, 1.15);
  assert.equal(rep.normalized.audio?.masteringCurve, 'transparent_broadcast_14lufs');
  assert.equal(
    rep.warnings.some((w) => /Missing "caption"|Missing "visual"|Optional "slices"/.test(w)),
    false,
  );
  assert.equal(
    rep.warnings.some((w) => w.includes('bgmEnabled is true while audio.bgmMode is "none"')),
    true,
  );

  const compiled = compileTimedStoryboard(rep.normalized, undefined, undefined, undefined, undefined, null, undefined, null, null, true);
  assert.equal(compiled.scenes[0].transitionKind, 'glass_swipe');

  const uploadJson = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Upload BGM Check',
    format: { aspectRatio: '9:16' },
    audio: { bgmEnabled: true, bgmMode: 'upload_bgm' },
    shots: [{ narration: 'नमस्ते।', durationSec: 3, background: 'blank_canvas' }],
  });
  const uploadRep = validateAndRepairStoryboardJson(uploadJson, DEFAULT_BRAND_PROFILE, {
    aspectRatio: '9:16',
    autoFixEnabled: true,
  });
  assert.equal(
    uploadRep.warnings.some((w) => w.includes('upload_bgm')),
    true,
  );
});

test('validateAndAutoFixBlueprint catches audio conflicts, voice gender mismatch, character/prop conflicts, extreme zoom swings, and high density', () => {
  const report = validateAndAutoFixBlueprint({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Audit Guards',
    language: 'mr',
    format: { aspectRatio: '9:16' },
    audio: {
      voiceMode: 'mr_marathi',
      bgmEnabled: true,
      bgmMode: 'none',
    },
    assetLibrary: {
      backgrounds: {
        stage: {
          backgroundShapes: Array.from({ length: 5 }, (_, i) => ({
            kind: 'circle',
            cx: i * 10,
            cy: 10,
            r: 2,
            fill: '#fff',
          })),
        },
      },
      characters: {
        guide: {
          name: 'Aarav',
          gender: 'male',
          voiceProfile: 'male_deep',
        },
      },
    },
    shots: [
      {
        narration: 'नमस्कार मित्रांनो.',
        durationSec: 5,
        speakerCharacterId: 'guide',
        background: 'blank_canvas',
        backgroundAssetRef: 'stage',
        backgroundShapes: Array.from({ length: 598 }, (_, i) => ({
          kind: 'circle',
          cx: i % 100,
          cy: 50,
          r: 1,
          fill: '#000',
        })),
        characters: [
          {
            characterId: 'guide',
            assetRef: 'guide',
            pose: 'seated',
            action: 'flying',
            expression: 'calm',
            facialExpression: 'laughing',
          },
          {
            characterId: 'other',
            pose: 'back_view',
            facing: 'right',
          },
        ],
        props: [
          {
            id: 'bike1',
            type: 'bike',
            attachTo: { characterId: 'guide', socket: 'rightHandSocket' },
          },
          {
            id: 'tree1',
            type: 'tree',
            trajectory: { type: 'homing', startT: 0, endT: 1, toX: 0.7, toY: 0.5 },
          },
        ],
        cameraKeyframes: [
          { t: 0, x: 50, y: 50, zoom: 0.6 },
          { t: 0.05, x: 50, y: 50, zoom: 3.5 },
        ],
        particleEmitters: Array.from({ length: 5 }, (_, idx) => ({
          id: `e${idx}`,
          x: 0.5,
          y: 0.5,
          shape: 'spark',
          count: 200,
        })),
        dialogueTurns: Array.from({ length: 26 }, () => ({
          speakerCharacterId: 'guide',
          text: 'हो.',
        })),
      },
    ],
  });

  const warningCodes = new Set(report.warnings.map((w) => w.code));
  const fixCodes = new Set(report.autoFixes.map((a) => a.code));

  assert.equal(fixCodes.has('AUDIO_BGM_MODE_NONE_CONFLICT'), true);
  assert.equal(warningCodes.has('AUDIO_VOICE_CHARACTER_GENDER_MISMATCH'), true);
  assert.equal(warningCodes.has('BG_SHAPES_MERGED_CAPPED'), true);
  assert.equal(warningCodes.has('CHAR_EXPRESSION_CONFLICT'), true);
  assert.equal(warningCodes.has('CHAR_POSE_ACTION_CONFLICT'), true);
  assert.equal(warningCodes.has('CHAR_BACK_VIEW_FACING_CONFLICT'), true);
  assert.equal(warningCodes.has('PROP_HAND_SOCKET_LARGE_OBJECT'), true);
  assert.equal(warningCodes.has('PROP_TRAJECTORY_IMMOVABLE'), true);
  assert.equal(warningCodes.has('CAMERA_KEYFRAMES_EXTREME_SWING'), true);
  assert.equal(warningCodes.has('PARTICLE_DENSITY_HIGH'), true);
  assert.equal(warningCodes.has('SHOT_DIALOGUE_TURNS_HIGH'), true);
});

test('validateAndRepairStoryboardJson preserves male voice gender when auto-mapping hi_* voices to en/mr/gu/bn', () => {
  const cases = [
    { lang: 'mr', hiVoice: 'hi_madhur_male', expected: 'mr_manohar_male' },
    { lang: 'en', hiVoice: 'hi_acharya_deep', expected: 'en_prabhat_male' },
    { lang: 'gu', hiVoice: 'hi_vikram_impact', expected: 'gu_niranjan_male' },
    { lang: 'bn', hiVoice: 'hi_madhur_male', expected: 'bn_bashkar_male' },
    { lang: 'mr', hiVoice: 'hi_swara_natural', expected: 'mr_marathi' },
  ];
  for (const tc of cases) {
    const raw = JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      presetName: 'Voice Gender Check',
      language: tc.lang,
      format: { aspectRatio: '9:16' },
      audio: { voiceMode: tc.hiVoice, bgmEnabled: false, bgmMode: 'none' },
      shots: [{ narration: 'नमस्ते।', durationSec: 3, background: 'blank_canvas' }],
    });
    const rep = validateAndRepairStoryboardJson(raw, DEFAULT_BRAND_PROFILE, {
      aspectRatio: '9:16',
      autoFixEnabled: true,
    });
    assert.equal(rep.normalized.audio?.voiceMode, tc.expected);
  }
});

test('validateAndAutoFixBlueprint warns on negative-Y stage-space path shapes without false-alarming valid local hill curves', () => {
  const offCanvas = validateAndAutoFixBlueprint({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Negative Y Path Check',
    language: 'hi',
    format: { aspectRatio: '9:16' },
    shots: [
      {
        narration: 'टेस्ट।',
        durationSec: 3,
        background: 'blank_canvas',
        backgroundShapes: [
          {
            kind: 'path',
            y: 5,
            d: 'M 0 -20 L 20 0 L 40 10',
            fill: '#334155',
          },
        ],
      },
    ],
  });
  assert.equal(
    offCanvas.warnings.some((w) => w.code === 'BG_PATH_NEGATIVE_Y'),
    true,
  );

  const validHill = validateAndAutoFixBlueprint({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Valid Hill Curve Check',
    language: 'hi',
    format: { aspectRatio: '9:16' },
    shots: [
      {
        narration: 'टेस्ट।',
        durationSec: 3,
        background: 'blank_canvas',
        backgroundShapes: [
          {
            kind: 'path',
            y: 78,
            d: 'M -52 0 Q 0 -14 52 0 L 52 30 L -52 30 Z',
            fill: '#1e293b',
          },
        ],
      },
    ],
  });
  assert.equal(
    validHill.warnings.some((w) => w.code === 'BG_PATH_NEGATIVE_Y'),
    false,
  );
});

test('4 rendering fixes: blackboard Z-order stays behind characters, dark neon eyes emit glow+catchlight, arm waving stays connected, and zoom_through fades outgoing HUD early', async () => {
  const { drawBlueprint2dScene } = await import('./blueprint2dSceneEngine');
  const { drawBrowserMotionFrame } = await import('./motionThemes');

  const createRecordingCtx = (width: number, height: number) => {
    const ops: Array<{ op: string; args: unknown[]; alpha: number; fillStyle: unknown; strokeStyle: unknown }> = [];
    const stack: Array<{ alpha: number; fillStyle: unknown; strokeStyle: unknown }> = [];
    let alpha = 1;
    let fillStyle: unknown = '#000';
    let strokeStyle: unknown = '#000';
    const noop = () => {};
    const makeGrad = () => ({ addColorStop: noop });
    const ctx: Record<string, unknown> = {
      canvas: { width, height },
      get globalAlpha() { return alpha; },
      set globalAlpha(v: number) { alpha = v; },
      get fillStyle() { return fillStyle; },
      set fillStyle(v: unknown) { fillStyle = v; },
      get strokeStyle() { return strokeStyle; },
      set strokeStyle(v: unknown) { strokeStyle = v; },
      globalCompositeOperation: 'source-over',
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      font: '16px sans-serif',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      filter: 'none',
      imageSmoothingEnabled: true,
      save: () => { stack.push({ alpha, fillStyle, strokeStyle }); },
      restore: () => {
        const prev = stack.pop();
        if (prev) {
          alpha = prev.alpha;
          fillStyle = prev.fillStyle;
          strokeStyle = prev.strokeStyle;
        }
      },
      getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
      setTransform: noop,
      translate: noop,
      rotate: noop,
      scale: noop,
      transform: noop,
      clearRect: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      arc: noop,
      arcTo: noop,
      ellipse: noop,
      rect: noop,
      roundRect: noop,
      quadraticCurveTo: noop,
      bezierCurveTo: noop,
      clip: noop,
      setLineDash: noop,
      createLinearGradient: makeGrad,
      createRadialGradient: () => {
        ops.push({ op: 'radialGrad', args: [], alpha, fillStyle, strokeStyle });
        return makeGrad();
      },
      measureText: (txt: string) => ({ width: txt.length * 8, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
      fillRect: (...args: unknown[]) => { ops.push({ op: 'fillRect', args, alpha, fillStyle, strokeStyle }); },
      strokeRect: noop,
      fill: () => { ops.push({ op: 'fill', args: [], alpha, fillStyle, strokeStyle }); },
      stroke: () => { ops.push({ op: 'stroke', args: [], alpha, fillStyle, strokeStyle }); },
      fillText: (txt: string, x: number, y: number) => { ops.push({ op: 'fillText', args: [txt, x, y], alpha, fillStyle, strokeStyle }); },
      strokeText: noop,
      drawImage: noop,
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, ops };
  };

  // 1. Z-order: blackboard + chalk text must render BEFORE character name/face/body (not on top in hud_overlay)
  // 2 & 4. Arm waving + dark-fill neon eye glow
  const rec = createRecordingCtx(360, 640);
  drawBlueprint2dScene({
    ctx: rec.ctx,
    width: 360,
    height: 640,
    shot: {
      narration: 'Hello classroom',
      durationSec: 4,
      background: 'blank_canvas',
      backgroundShapes: [
        {
          id: 'classroom_blackboard',
          kind: 'rounded_rect',
          x: 50,
          y: 42,
          w: 60,
          h: 24,
          fill: '#14532d',
          stroke: '#92400e',
          strokeWidth: 2,
        },
        {
          id: 'board_formula',
          kind: 'text',
          x: 50,
          y: 42,
          text: 'E=MC2',
          fontSize: 16,
          fill: '#ffffff',
        },
      ],
      characters: [
        {
          characterId: 'neon_teacher',
          name: 'NeonTeacher',
          x: 0.5,
          y: 0.72,
          scale: 1,
          action: 'waving',
          customShapes: [
            { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 10, w: 32, h: 42, fill: '#0A0A1A', stroke: '#00F5FF', strokeWidth: 2 },
            { partRole: 'head', kind: 'circle', x: 0, y: -26, r: 18, fill: '#0A0A1A', stroke: '#00F5FF', strokeWidth: 2 },
            { partRole: 'eyes', kind: 'circle', x: -6, y: -28, r: 4, fill: '#0A0A1A', stroke: '#00F5FF', strokeWidth: 2, shadowColor: '#00F5FF', shadowBlur: 12 },
            { partRole: 'eyes', kind: 'circle', x: 6, y: -28, r: 4, fill: '#0A0A1A', stroke: '#00F5FF', strokeWidth: 2, shadowColor: '#00F5FF', shadowBlur: 12 },
            { partRole: 'left_arm', kind: 'rounded_rect', x: -24, y: 4, w: 12, h: 32, rotationDeg: 10, fill: '#0A0A1A', stroke: '#00F5FF', strokeWidth: 2 },
            { partRole: 'right_arm', kind: 'rounded_rect', x: 24, y: 4, w: 12, h: 32, rotationDeg: -10, fill: '#0A0A1A', stroke: '#00F5FF', strokeWidth: 2 },
          ],
        },
      ],
    } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
    driverState: {
      intensity: 0.5,
      beatPulse: 0,
      energy: 0.5,
      expression: 'happy',
      gesture: 'wave',
      cameraZoom: 1,
      cameraPanX: 0,
      cameraPanY: 0,
      captionPop: 1,
    } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
    globalSec: 1.2,
    localSec: 1.2,
    sceneProgress: 0.3,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#00F5FF',
    metallicAccent: '#fde68a',
  });

  const boardTextIdx = rec.ops.findIndex((o) => o.op === 'fillText' && String(o.args[0]).includes('E=MC2'));
  const neonGlowGradCount = rec.ops.filter((o) => o.op === 'radialGrad').length;
  const charLabelIdx = rec.ops.findIndex((o) => o.op === 'fillText' && String(o.args[0]).includes('NeonTeacher'));
  assert.ok(boardTextIdx >= 0, 'Blackboard formula text should render');
  assert.ok(neonGlowGradCount >= 2, 'Dark-filled neon eyes should render radial glowing iris gradients');
  if (charLabelIdx >= 0) {
    assert.ok(boardTextIdx < charLabelIdx, 'Blackboard text must render before character overlay/label');
  }

  // 3. Transition zoom_through: outgoing HUD fades to 0 by t = 0.28 while incoming stays clean
  const recOut = createRecordingCtx(360, 640);
  drawBlueprint2dScene({
    ctx: recOut.ctx,
    width: 360,
    height: 640,
    shot: {
      narration: 'Outgoing',
      durationSec: 3,
      title: 'OLD SHOT TITLE',
      badge: 'OLD BADGE',
      background: 'blank_canvas',
      backgroundShapes: [
        { id: 'hud_pill_old', layer: 'hud_overlay', kind: 'text', x: 50, y: 12, text: 'OUTGOING HUD', fontSize: 14, fill: '#fff' },
      ],
    } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
    driverState: { intensity: 0.5, beatPulse: 0, energy: 0.5 } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
    globalSec: 2.9,
    localSec: 2.9,
    sceneProgress: 0.98,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#38bdf8',
    metallicAccent: '#fde68a',
    hudOverlayOpacity: 0,
  });
  assert.equal(
    recOut.ops.some((o) => o.op === 'fillText' && String(o.args[0]).includes('OUTGOING HUD')),
    false,
    'Outgoing HUD overlay text must be skipped when hudOverlayOpacity is 0 (t >= 0.28)',
  );

  // Also ensure drawBrowserMotionFrame runs cleanly across zoom_through midpoint
  const recTrans = createRecordingCtx(360, 640);
  const repTrans = validateAndRepairStoryboardJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      presetName: 'Zoom Through Check',
      language: 'en',
      format: { aspectRatio: '9:16' },
      shots: [
        { narration: 'First shot', durationSec: 2, title: 'SHOT ONE', background: 'blank_canvas', transition: 'cut' },
        { narration: 'Second shot', durationSec: 2, title: 'SHOT TWO', background: 'blank_canvas', transition: 'zoom_through' },
      ],
    }),
    DEFAULT_BRAND_PROFILE,
    { aspectRatio: '9:16', autoFixEnabled: true },
  );
  const compiled = compileTimedStoryboard(
    repTrans.normalized,
    undefined,
    undefined,
    undefined,
    undefined,
    null,
    undefined,
    null,
    null,
    true,
  );
  assert.doesNotThrow(() => {
    drawBrowserMotionFrame({
      ctx: recTrans.ctx,
      width: 360,
      height: 640,
      timeSec: compiled.scenes[1].startSec + 0.10,
      totalDurationSec: compiled.totalDurationSec,
      scenes: compiled.scenes,
      theme: 'cinematic_vedic' as Parameters<typeof drawBrowserMotionFrame>[0]['theme'],
      brand: DEFAULT_BRAND_PROFILE,
      logoImage: null,
      globalBgImage: null,
    });
  });
});

test('Auto-face overlay is suppressed on custom characters with partRole="head" facial features and near-black silhouettes, while preserving legacy blank skin heads', () => {
  const createFaceRecCtx = () => {
    const ops: Array<{ op: string; fillStyle: unknown; strokeStyle: unknown; args: unknown[] }> = [];
    let fillStyle: unknown = '#000';
    let strokeStyle: unknown = '#000';
    const noop = () => {};
    const makeGrad = () => ({ addColorStop: noop });
    const ctx: Record<string, unknown> = {
      canvas: { width: 640, height: 360 },
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      font: '16px sans-serif',
      textAlign: 'center',
      textBaseline: 'middle',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      get fillStyle() { return fillStyle; },
      set fillStyle(v: unknown) { fillStyle = v; },
      get strokeStyle() { return strokeStyle; },
      set strokeStyle(v: unknown) { strokeStyle = v; },
      save: noop,
      restore: noop,
      translate: noop,
      rotate: noop,
      scale: noop,
      transform: noop,
      clearRect: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      arc: (...args: unknown[]) => { ops.push({ op: 'arc', fillStyle, strokeStyle, args }); },
      arcTo: noop,
      ellipse: (...args: unknown[]) => { ops.push({ op: 'ellipse', fillStyle, strokeStyle, args }); },
      rect: noop,
      roundRect: noop,
      quadraticCurveTo: (...args: unknown[]) => { ops.push({ op: 'qcurve', fillStyle, strokeStyle, args }); },
      bezierCurveTo: noop,
      clip: noop,
      setLineDash: noop,
      createLinearGradient: makeGrad,
      createRadialGradient: makeGrad,
      measureText: (txt: string) => ({ width: txt.length * 8, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
      fillRect: noop,
      strokeRect: noop,
      fill: () => { ops.push({ op: 'fill', fillStyle, strokeStyle, args: [] }); },
      stroke: () => { ops.push({ op: 'stroke', fillStyle, strokeStyle, args: [] }); },
      fillText: noop,
      strokeText: noop,
      drawImage: noop,
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, ops };
  };

  const renderChar = (charSpec: Record<string, unknown>, isSpeaking = true) => {
    const rec = createFaceRecCtx();
    drawBlueprint2dScene({
      ctx: rec.ctx,
      width: 640,
      height: 360,
      shot: {
        narration: 'Hello testing face',
        dialogue: isSpeaking ? 'Hello testing face' : undefined,
        durationSec: 3,
        background: 'blank_canvas',
        characters: [charSpec],
      } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
      driverState: {
        intensity: 0.6,
        beatPulse: 0,
        energy: 0.6,
        mouthOpenness: isSpeaking ? 0.65 : 0,
        viseme: isSpeaking ? 'aa' : 'rest',
        expression: 'happy',
      } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
      globalSec: 1.0,
      localSec: 1.0,
      sceneProgress: 0.3,
      primaryBg: '#0f172a',
      secondaryBg: '#1e293b',
      accentColor: '#38bdf8',
      metallicAccent: '#fde68a',
    });
    // `drawCharacterFace` paints crisp sclera `#FAF9F6` / `#FFFFFF` / `#FFFDF9` / `#F8FAFC` eye whites
    const brightWhiteFills = rec.ops.filter(
      (o) =>
        o.op === 'fill' &&
        typeof o.fillStyle === 'string' &&
        ['#faf9f6', '#ffffff', '#fffdf9', '#fefefe', '#f8fafc'].includes(o.fillStyle.toLowerCase()),
    ).length;
    const redMouthFills = rec.ops.filter(
      (o) =>
        o.op === 'fill' &&
        typeof o.fillStyle === 'string' &&
        ['#7f1d1d', '#5c1414', '#4a0d0d', '#991b1b', '#e11d48', '#f43f5e'].includes(o.fillStyle.toLowerCase()),
    ).length;
    return { brightWhiteFills, redMouthFills };
  };

  // 1) Custom character with eyes + glasses + mouth all tagged partRole="head"
  const customInHead = renderChar({
    characterId: 'custom_granny',
    style: 'custom',
    autoLimbs: true,
    facialExpression: 'happy',
    action: 'talking',
    customShapes: [
      { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 12, w: 34, h: 46, fill: '#475569' },
      { partRole: 'head', kind: 'circle', x: 0, y: -30, r: 20, fill: '#f1c27d' },
      { partRole: 'head', kind: 'circle', x: -7, y: -32, r: 4, fill: '#1e293b' },
      { partRole: 'head', kind: 'circle', x: 7, y: -32, r: 4, fill: '#1e293b' },
      { partRole: 'head', kind: 'ring', x: -7, y: -32, r: 6, stroke: '#d97706', strokeWidth: 1.5 },
      { partRole: 'head', kind: 'ring', x: 7, y: -32, r: 6, stroke: '#d97706', strokeWidth: 1.5 },
      { partRole: 'head', kind: 'line', x1: -5, y1: -20, x2: 5, y2: -20, stroke: '#7c2d12', strokeWidth: 2 },
    ],
  });
  assert.equal(customInHead.brightWhiteFills, 0, 'Must NOT stamp white cartoon auto-eyes over partRole="head" custom eyes/glasses');
  assert.equal(customInHead.redMouthFills, 0, 'Must NOT stamp cartoon auto-mouth over partRole="head" custom mouth line');

  // 2) Pure black silhouette custom character with no explicit eyes/mouth
  const blackSilhouette = renderChar({
    characterId: 'shadow_ninja',
    style: 'custom',
    autoLimbs: true,
    facialExpression: 'happy',
    action: 'talking',
    customShapes: [
      { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 12, w: 34, h: 46, fill: '#000000' },
      { partRole: 'head', kind: 'circle', x: 0, y: -30, r: 20, fill: '#000000' },
    ],
  });
  assert.equal(blackSilhouette.brightWhiteFills, 0, 'Must NOT stamp bright white cartoon eyes on pure black silhouette');
  assert.equal(blackSilhouette.redMouthFills, 0, 'Must NOT stamp red/open cartoon mouth on pure black silhouette');

  // 3) Control: legacy blank skin-colored head with autoLimbs=true still receives auto-face
  const blankLegacy = renderChar({
    characterId: 'legacy_blank',
    style: 'custom',
    autoLimbs: true,
    action: 'talking',
    customShapes: [
      { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 12, w: 34, h: 46, fill: '#2563eb' },
      { partRole: 'head', kind: 'circle', x: 0, y: -30, r: 20, fill: '#f1c27d' },
    ],
  });
  assert.ok(blankLegacy.brightWhiteFills >= 2 || blankLegacy.redMouthFills >= 1, 'Legacy blank skin head with autoLimbs=true should still get an auto-face');
});

test('Authored 2-row 8-character grid with lockFeetToGround=true preserves both row Y heights and aligned columns without collapsing', () => {
  const width = 1280;
  const height = 720;
  const labels = new Map<string, { x: number; y: number }>();
  const noop = () => {};
  const makeGrad = () => ({ addColorStop: noop });
  const ctx: Record<string, unknown> = {
    canvas: { width, height },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    fillStyle: '#000',
    strokeStyle: '#000',
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    transform: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    clip: noop,
    setLineDash: noop,
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    measureText: (txt: string) => ({ width: txt.length * 8, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
    fillRect: noop,
    strokeRect: noop,
    fill: noop,
    stroke: noop,
    fillText: (txt: string, x: number, y: number) => {
      if (txt.startsWith('R1_') || txt.startsWith('R2_')) {
        labels.set(txt, { x, y });
      }
    },
    strokeText: noop,
    drawImage: noop,
  };

  // Track exact character root transforms instead of depending on pill hide policy
  const rootTranslates: Array<{ x: number; y: number }> = [];
  let saveDepth = 0;
  let lastTx = 0;
  let lastTy = 0;
  const txStack: Array<{ x: number; y: number }> = [];
  ctx.save = () => {
    saveDepth++;
    txStack.push({ x: lastTx, y: lastTy });
  };
  ctx.restore = () => {
    saveDepth = Math.max(0, saveDepth - 1);
    const prev = txStack.pop();
    if (prev) {
      lastTx = prev.x;
      lastTy = prev.y;
    }
  };
  ctx.translate = (dx: number, dy: number) => {
    lastTx += dx;
    lastTy += dy;
  };
  // Track unique marker fill colors per character shirt so we measure exact rendered anchor (x, y)
  const shirtHexes = ['#101010', '#101020', '#101030', '#101040', '#201010', '#201020', '#201030', '#201040'];
  const markerPositions = new Map<string, { x: number; y: number }>();
  let curFill = '#000';
  Object.defineProperty(ctx, 'fillStyle', {
    get: () => curFill,
    set: (v: string) => { curFill = v; },
  });
  ctx.fill = () => {
    const key = String(curFill).toLowerCase();
    if (shirtHexes.includes(key) && !markerPositions.has(key)) {
      markerPositions.set(key, { x: lastTx, y: lastTy });
    }
  };

  const colXs = [0.16, 0.39, 0.61, 0.84];
  const characters = [
    ...colXs.map((x, i) => ({
      characterId: `r1_${i}`,
      name: `R1_${i}`,
      x,
      y: 0.55,
      scale: 0.8,
      lockFeetToGround: true,
      style: 'custom' as const,
      customShapes: [
        { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 12, w: 30, h: 42, fill: shirtHexes[i] },
        { partRole: 'head', kind: 'circle', x: 0, y: -28, r: 16, fill: '#f1c27d' },
      ],
    })),
    ...colXs.map((x, i) => ({
      characterId: `r2_${i}`,
      name: `R2_${i}`,
      x,
      y: 0.80,
      scale: 0.8,
      lockFeetToGround: true,
      style: 'custom' as const,
      customShapes: [
        { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 12, w: 30, h: 42, fill: shirtHexes[4 + i] },
        { partRole: 'head', kind: 'circle', x: 0, y: -28, r: 16, fill: '#f1c27d' },
      ],
    })),
  ];

  drawBlueprint2dScene({
    ctx: ctx as unknown as CanvasRenderingContext2D,
    width,
    height,
    shot: {
      narration: 'Two rows of four characters',
      durationSec: 4,
      background: 'blank_canvas',
      characters,
    } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
    driverState: { intensity: 0.3, beatPulse: 0, energy: 0.3 } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.25,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#38bdf8',
    metallicAccent: '#fde68a',
  });

  const row1Pts = shirtHexes.slice(0, 4).map((h) => markerPositions.get(h)).filter(Boolean) as Array<{ x: number; y: number }>;
  const row2Pts = shirtHexes.slice(4, 8).map((h) => markerPositions.get(h)).filter(Boolean) as Array<{ x: number; y: number }>;
  assert.equal(row1Pts.length, 4, 'All 4 upper-row characters should render');
  assert.equal(row2Pts.length, 4, 'All 4 lower-row characters should render');

  const avgRow1Y = row1Pts.reduce((s, p) => s + p.y, 0) / 4;
  const avgRow2Y = row2Pts.reduce((s, p) => s + p.y, 0) / 4;
  assert.ok(
    avgRow2Y - avgRow1Y >= height * 0.14,
    `Expected 2 distinct grounded rows separated vertically (row1Y=${avgRow1Y.toFixed(1)}, row2Y=${avgRow2Y.toFixed(1)}, diff=${(avgRow2Y - avgRow1Y).toFixed(1)})`,
  );
  // Confirm columns stayed aligned (not flattened into 8 slots across 1 row)
  for (let i = 0; i < 4; i++) {
    assert.ok(
      Math.abs(row1Pts[i].x - row2Pts[i].x) <= width * 0.04,
      `Expected column ${i} to remain aligned between rows (r1.x=${row1Pts[i].x.toFixed(1)}, r2.x=${row2Pts[i].x.toFixed(1)})`,
    );
    assert.ok(
      row1Pts[i].x > 20 && row1Pts[i].x < width - 20 && row2Pts[i].x > 20 && row2Pts[i].x < width - 20,
      `Expected all row characters safely inside screen bounds (got ${row1Pts[i].x.toFixed(1)}, ${row2Pts[i].x.toFixed(1)})`,
    );
  }
  void rootTranslates;
  void saveDepth;
});

test('Wide single-bar visor/glasses under partRole="head" suppresses auto-face overlay, and asymmetric 4+1 rows preserve vertical depth', () => {
  const noop = () => {};
  const makeGrad = () => ({ addColorStop: noop });
  const faceOps: Array<{ op: string; fillStyle: unknown }> = [];
  let fStyle: unknown = '#000';
  const fCtx: Record<string, unknown> = {
    canvas: { width: 640, height: 360 },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    get fillStyle() { return fStyle; },
    set fillStyle(v: unknown) { fStyle = v; },
    strokeStyle: '#000',
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    transform: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    clip: noop,
    setLineDash: noop,
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    measureText: (txt: string) => ({ width: txt.length * 8, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
    fillRect: noop,
    strokeRect: noop,
    fill: () => { faceOps.push({ op: 'fill', fillStyle: fStyle }); },
    stroke: noop,
    fillText: noop,
    strokeText: noop,
    drawImage: noop,
  };

  drawBlueprint2dScene({
    ctx: fCtx as unknown as CanvasRenderingContext2D,
    width: 640,
    height: 360,
    shot: {
      narration: 'Visor hero speaks',
      dialogue: 'Visor hero speaks',
      durationSec: 3,
      background: 'blank_canvas',
      characters: [
        {
          characterId: 'visor_hero',
          style: 'custom',
          autoLimbs: true,
          action: 'talking',
          facialExpression: 'happy',
          customShapes: [
            { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 12, w: 34, h: 46, fill: '#334155' },
            { partRole: 'head', kind: 'circle', x: 0, y: -30, r: 20, fill: '#f1c27d' },
            { partRole: 'head', kind: 'rounded_rect', x: 0, y: -32, w: 28, h: 8, fill: '#0ea5e9' },
          ],
        },
      ],
    } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
    driverState: { intensity: 0.5, beatPulse: 0, energy: 0.5, mouthOpenness: 0.6, viseme: 'aa' } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.3,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#38bdf8',
    metallicAccent: '#fde68a',
  });
  const scleraFills = faceOps.filter(
    (o) => typeof o.fillStyle === 'string' && ['#faf9f6', '#ffffff', '#fffdf9', '#fefefe', '#f8fafc'].includes(o.fillStyle.toLowerCase()),
  ).length;
  assert.equal(scleraFills, 0, 'Wide single-bar visor/glasses in partRole="head" must suppress auto-face overlay');

  // Asymmetric 4+1 multi-row grounded layout
  const markerHexes = ['#112233', '#112244', '#112255', '#112266', '#442211'];
  const pts = new Map<string, { x: number; y: number }>();
  let tx = 0;
  let ty = 0;
  const stack: Array<{ x: number; y: number }> = [];
  let curF = '#000';
  const rCtx: Record<string, unknown> = {
    canvas: { width: 1280, height: 720 },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    get fillStyle() { return curF; },
    set fillStyle(v: string) { curF = v; },
    strokeStyle: '#000',
    save: () => { stack.push({ x: tx, y: ty }); },
    restore: () => { const p = stack.pop(); if (p) { tx = p.x; ty = p.y; } },
    translate: (dx: number, dy: number) => { tx += dx; ty += dy; },
    rotate: noop,
    scale: noop,
    transform: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    clip: noop,
    setLineDash: noop,
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    measureText: (txt: string) => ({ width: txt.length * 8, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
    fillRect: noop,
    strokeRect: noop,
    fill: () => {
      const k = String(curF).toLowerCase();
      if (markerHexes.includes(k) && !pts.has(k)) pts.set(k, { x: tx, y: ty });
    },
    stroke: noop,
    fillText: noop,
    strokeText: noop,
    drawImage: noop,
  };
  drawBlueprint2dScene({
    ctx: rCtx as unknown as CanvasRenderingContext2D,
    width: 1280,
    height: 720,
    shot: {
      narration: 'Four background and one hero',
      durationSec: 4,
      background: 'blank_canvas',
      characters: [
        ...[0.18, 0.39, 0.61, 0.82].map((x, i) => ({
          characterId: `bg_${i}`,
          x,
          y: 0.55,
          scale: 0.8,
          lockFeetToGround: true,
          style: 'custom' as const,
          customShapes: [
            { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 12, w: 30, h: 42, fill: markerHexes[i] },
            { partRole: 'head', kind: 'circle', x: 0, y: -28, r: 16, fill: '#f1c27d' },
          ],
        })),
        {
          characterId: 'hero_fg',
          x: 0.5,
          y: 0.80,
          scale: 0.9,
          lockFeetToGround: true,
          style: 'custom' as const,
          customShapes: [
            { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 12, w: 30, h: 42, fill: markerHexes[4] },
            { partRole: 'head', kind: 'circle', x: 0, y: -28, r: 16, fill: '#f1c27d' },
          ],
        },
      ],
    } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
    driverState: { intensity: 0.3, beatPulse: 0, energy: 0.3 } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.25,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#38bdf8',
    metallicAccent: '#fde68a',
  });
  const bgAvgY = markerHexes.slice(0, 4).reduce((sum, h) => sum + (pts.get(h)?.y ?? 0), 0) / 4;
  const heroY = pts.get(markerHexes[4])?.y ?? 0;
  assert.ok(heroY - bgAvgY >= 720 * 0.14, `Expected asymmetric 4+1 layout to preserve vertical row gap (bgY=${bgAvgY.toFixed(1)}, heroY=${heroY.toFixed(1)})`);
});

test('Fix 1: HUD card interior circle, play triangle polygon, and bottom progress rounded_rect all render on top of the card in array order', () => {
  const noop = () => {};
  const makeGrad = () => ({ addColorStop: noop });
  const drawOrder: string[] = [];
  let curFill = '#000';
  const ctx: Record<string, unknown> = {
    canvas: { width: 1280, height: 720 },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    get fillStyle() { return curFill; },
    set fillStyle(v: string) { curFill = v; },
    strokeStyle: '#000',
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    transform: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    clip: noop,
    setLineDash: noop,
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    measureText: (txt: string) => ({ width: txt.length * 8, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
    fillRect: noop,
    strokeRect: noop,
    fill: () => {
      if (typeof curFill === 'string') drawOrder.push(curFill.toLowerCase());
    },
    stroke: noop,
    fillText: noop,
    strokeText: noop,
    drawImage: noop,
  };

  drawBlueprint2dScene({
    ctx: ctx as unknown as CanvasRenderingContext2D,
    width: 1280,
    height: 720,
    shot: {
      narration: 'Card demo',
      durationSec: 4,
      background: 'blank_canvas',
      backgroundShapes: [
        { kind: 'rounded_rect', x: 50, y: 62, w: 34, h: 32, borderRadius: 16, fill: '#1e293b', anchor: 'center' },
        { kind: 'text', x: 50, y: 54, text: 'Video Ready', fontSize: 18, color: '#f8fafc' },
        { kind: 'circle', cx: 50, cy: 65, r: 5, fill: '#ec4899' },
        { kind: 'polygon', points: [[48.5, 62.5], [48.5, 67.5], [52.5, 65]], fill: '#ffffff' },
        { kind: 'rounded_rect', x: 50, y: 74, w: 22, h: 2.2, borderRadius: 4, fill: '#22c55e', anchor: 'center' },
      ],
    } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
    driverState: { intensity: 0.2, beatPulse: 0, energy: 0.2 } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.25,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#38bdf8',
    metallicAccent: '#fde68a',
  });

  const cardIdx = drawOrder.indexOf('#1e293b');
  const circleIdx = drawOrder.indexOf('#ec4899');
  const polyIdx = drawOrder.indexOf('#ffffff');
  const barIdx = drawOrder.indexOf('#22c55e');
  assert.ok(cardIdx >= 0, 'Card background should draw');
  assert.ok(circleIdx > cardIdx, `Pink circle (${circleIdx}) must draw after card (${cardIdx})`);
  assert.ok(polyIdx > circleIdx, `White play triangle (${polyIdx}) must draw after pink circle (${circleIdx})`);
  assert.ok(barIdx > polyIdx, `Bottom progress bar (${barIdx}) must draw after play triangle (${polyIdx})`);
});

test('Fix 2: 0..100 background rounded_rect borderRadius scales proportionally (not capsule) and manual shadow rect stays paired & expands with foreground pill', () => {
  const noop = () => {};
  const makeGrad = () => ({ addColorStop: noop });
  const recordedRects: Array<{ fill: string; w: number; h: number; r: number }> = [];
  let curFill = '#000';
  let lastRoundRect: { w: number; h: number; r: number } | null = null;
  let lastArcToR: number | null = null;
  let lastMove: { x: number; y: number } | null = null;
  let lastRectBounds: { w: number; h: number } | null = null;
  const pathPts: Array<{ x: number; y: number }> = [];
  const ctx: Record<string, unknown> = {
    canvas: { width: 1920, height: 1080 },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    get fillStyle() { return curFill; },
    set fillStyle(v: string) { curFill = v; },
    strokeStyle: '#000',
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    transform: noop,
    clearRect: noop,
    beginPath: () => { lastRoundRect = null; lastArcToR = null; lastMove = null; lastRectBounds = null; pathPts.length = 0; },
    closePath: noop,
    moveTo: (x: number, y: number) => { lastMove = { x, y }; pathPts.push({ x, y }); },
    lineTo: (x: number, y: number) => { pathPts.push({ x, y }); },
    arc: noop,
    arcTo: (x1: number, y1: number, _x2: number, _y2: number, r: number) => {
      if (lastArcToR === null) lastArcToR = r;
      pathPts.push({ x: x1, y: y1 });
    },
    ellipse: noop,
    rect: (_x: number, _y: number, w: number, h: number) => { lastRectBounds = { w, h }; },
    roundRect: (_x: number, _y: number, w: number, h: number, r: number | number[]) => {
      const rv = Array.isArray(r) ? r[0] : r;
      lastRoundRect = { w, h, r: rv };
    },
    quadraticCurveTo: (_cx: number, _cy: number, x: number, y: number) => {
      if (lastArcToR === null && lastMove && pathPts.length > 0) {
        const p = pathPts[pathPts.length - 1];
        lastArcToR = Math.max(Math.abs(x - p.x), Math.abs(y - p.y));
      }
      pathPts.push({ x, y });
    },
    bezierCurveTo: noop,
    clip: noop,
    setLineDash: noop,
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    measureText: (txt: string) => ({ width: txt.length * 14, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 4 }),
    fillRect: noop,
    strokeRect: noop,
    fill: () => {
      if (typeof curFill !== 'string') return;
      if (lastRoundRect) {
        recordedRects.push({ fill: curFill.toLowerCase(), w: lastRoundRect.w, h: lastRoundRect.h, r: lastRoundRect.r });
      } else if (pathPts.length >= 4 && lastArcToR !== null) {
        const xs = pathPts.map((p) => p.x);
        const ys = pathPts.map((p) => p.y);
        const w = Math.max(...xs) - Math.min(...xs);
        const h = Math.max(...ys) - Math.min(...ys);
        recordedRects.push({ fill: curFill.toLowerCase(), w, h, r: lastArcToR });
      } else if (lastRectBounds) {
        recordedRects.push({ fill: curFill.toLowerCase(), w: lastRectBounds.w, h: lastRectBounds.h, r: 0 });
      }
    },
    stroke: noop,
    fillText: noop,
    strokeText: noop,
    drawImage: noop,
  };

  drawBlueprint2dScene({
    ctx: ctx as unknown as CanvasRenderingContext2D,
    width: 1920,
    height: 1080,
    shot: {
      narration: 'Corner radius test',
      durationSec: 4,
      background: 'blank_canvas',
      backgroundShapes: [
        { kind: 'rounded_rect', x: 51, y: 21, w: 12, h: 12, borderRadius: 16, fill: '#000000', opacity: 0.35, anchor: 'center' },
        { kind: 'rounded_rect', x: 50, y: 20, w: 12, h: 12, borderRadius: 16, fill: '#2563eb', anchor: 'center' },
        { kind: 'text', x: 50, y: 20, text: 'यह एक बहुत लंबा हिंदी टाइटल है', fontSize: 16, color: '#ffffff' },
      ],
    } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
    driverState: { intensity: 0.2, beatPulse: 0, energy: 0.2 } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.25,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#38bdf8',
    metallicAccent: '#fde68a',
  });

  const fgRect = recordedRects.find((r) => r.fill === '#2563eb');
  const shadowRect = recordedRects.find((r) => r.fill === '#000000' && r.w > 100);
  assert.ok(fgRect, 'Foreground rounded_rect pill should render');
  assert.ok(shadowRect, 'Manual drop-shadow rounded_rect should render alongside foreground pill');
  // At 1080p, borderRadius:16 scales by 1080/720 = 1.5 -> ~24px (NOT 16 * 10.8 = 172.8px capsule!)
  assert.ok(fgRect!.r >= 18 && fgRect!.r <= 30, `Expected crisp ~24px corner radius at 1080p, got ${fgRect!.r.toFixed(1)}`);
  // Shadow rect must expand to match foreground pill width/height when long Indic text widens it
  assert.ok(Math.abs(shadowRect!.w - fgRect!.w) <= 2, `Shadow width (${shadowRect!.w.toFixed(1)}) should match expanded pill width (${fgRect!.w.toFixed(1)})`);
  assert.ok(Math.abs(shadowRect!.h - fgRect!.h) <= 2, `Shadow height (${shadowRect!.h.toFixed(1)}) should match expanded pill height (${fgRect!.h.toFixed(1)})`);
});

test('Fix 3: sanitizeBlueprintShotSpec preserves authored multi-row y:0.55 and y:0.80 when lockFeetToGround is true', () => {
  const shot = {
    narration: 'Two rows of four characters',
    durationSec: 4,
    background: 'classroom',
    characters: [
      ...[0.16, 0.38, 0.62, 0.84].map((x, i) => ({
        characterId: `top_${i}`,
        name: `Top ${i + 1}`,
        x,
        y: 0.55,
        lockFeetToGround: true,
        role: 'student',
      })),
      ...[0.16, 0.38, 0.62, 0.84].map((x, i) => ({
        characterId: `bot_${i}`,
        name: `Bot ${i + 1}`,
        x,
        y: 0.80,
        lockFeetToGround: true,
        role: 'student',
      })),
    ],
  } as Parameters<typeof sanitizeBlueprintShotSpec>[0];

  const sanitized = sanitizeBlueprintShotSpec(shot, {
    shotIndex: 7,
    forceRun: true,
    repairs: [],
  });
  const topYs = (sanitized.characters || []).slice(0, 4).map((c) => c.y ?? -1);
  const botYs = (sanitized.characters || []).slice(4, 8).map((c) => c.y ?? -1);
  const topXs = (sanitized.characters || []).slice(0, 4).map((c) => c.x ?? -1);
  const botXs = (sanitized.characters || []).slice(4, 8).map((c) => c.x ?? -1);
  assert.ok(topYs.every((y) => Math.abs(y - 0.55) <= 0.02), `Expected upper row preserved near y=0.55, got ${topYs.join(',')}`);
  assert.ok(botYs.every((y) => Math.abs(y - 0.80) <= 0.02), `Expected lower row preserved near y=0.80, got ${botYs.join(',')}`);
  for (let col = 0; col < 4; col++) {
    assert.ok(
      Math.abs(topXs[col] - botXs[col]) <= 0.01,
      `Expected column ${col} to remain aligned between rows (top.x=${topXs[col]}, bot.x=${botXs[col]})`,
    );
  }
});

test('Fix 4: dense 8-character multi-row name pills stay readable (>=12px landscape) and separated without overlap', () => {
  const noop = () => {};
  const makeGrad = () => ({ addColorStop: noop });
  const drawnPills: Array<{ text: string; fontPx: number; x: number; y: number }> = [];
  let curFont = '16px sans-serif';
  let tx = 0;
  let ty = 0;
  let sx = 1;
  let sy = 1;
  const stack: Array<{ tx: number; ty: number; sx: number; sy: number }> = [];
  const ctx: Record<string, unknown> = {
    canvas: { width: 1280, height: 720 },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    get font() { return curFont; },
    set font(v: string) { curFont = v; },
    textAlign: 'center',
    textBaseline: 'middle',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    fillStyle: '#fff',
    strokeStyle: '#000',
    save: () => { stack.push({ tx, ty, sx, sy }); },
    restore: () => { const p = stack.pop(); if (p) { tx = p.tx; ty = p.ty; sx = p.sx; sy = p.sy; } },
    translate: (dx: number, dy: number) => { tx += dx * sx; ty += dy * sy; },
    rotate: noop,
    scale: (fx: number, fy: number) => { sx *= fx; sy *= fy; },
    transform: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    clip: noop,
    setLineDash: noop,
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    measureText: (txt: string) => {
      const m = /(\d+(?:\.\d+)?)px/.exec(curFont);
      const px = m ? Number(m[1]) : 14;
      return { width: txt.length * px * 0.56, actualBoundingBoxAscent: px * 0.72, actualBoundingBoxDescent: px * 0.2 };
    },
    fillRect: noop,
    strokeRect: noop,
    fill: noop,
    stroke: noop,
    fillText: (text: string, x: number, y: number) => {
      if (text.startsWith('Char')) {
        const m = /(\d+(?:\.\d+)?)px/.exec(curFont);
        const rawPx = m ? Number(m[1]) : 0;
        drawnPills.push({ text, fontPx: rawPx * sy, x: tx + x * sx, y: ty + y * sy });
      }
    },
    strokeText: noop,
    drawImage: noop,
  };

  drawBlueprint2dScene({
    ctx: ctx as unknown as CanvasRenderingContext2D,
    width: 1280,
    height: 720,
    shot: {
      narration: 'Dense two-row cast',
      durationSec: 4,
      background: 'blank_canvas',
      characters: [
        ...[0.15, 0.38, 0.62, 0.85].map((x, i) => ({
          characterId: `c_top_${i}`,
          name: `CharTop${i + 1}`,
          x,
          y: 0.55,
          scale: 0.72,
          lockFeetToGround: true,
          style: 'custom' as const,
          customShapes: [
            { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 12, w: 30, h: 42, fill: '#334155' },
            { partRole: 'head', kind: 'circle', x: 0, y: -28, r: 16, fill: '#f1c27d' },
          ],
        })),
        ...[0.15, 0.38, 0.62, 0.85].map((x, i) => ({
          characterId: `c_bot_${i}`,
          name: `CharBot${i + 1}`,
          x,
          y: 0.80,
          scale: 0.78,
          lockFeetToGround: true,
          style: 'custom' as const,
          customShapes: [
            { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 12, w: 30, h: 42, fill: '#475569' },
            { partRole: 'head', kind: 'circle', x: 0, y: -28, r: 16, fill: '#f1c27d' },
          ],
        })),
      ],
    } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
    driverState: { intensity: 0.2, beatPulse: 0, energy: 0.2 } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.25,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#38bdf8',
    metallicAccent: '#fde68a',
  });

  assert.equal(drawnPills.length, 8, `Expected all 8 character name pills rendered, got ${drawnPills.length}`);
  for (const p of drawnPills) {
    assert.ok(p.fontPx >= 11.5, `Expected readable pill font >= 12px for ${p.text}, got ${p.fontPx.toFixed(1)}`);
    assert.ok(p.y >= 8 && p.y <= 712, `Expected pill ${p.text} inside screen vertically, got y=${p.y.toFixed(1)}`);
  }
  const topRowPills = drawnPills.filter((p) => p.text.startsWith('CharTop')).sort((a, b) => a.x - b.x);
  assert.equal(topRowPills.length, 4);
  // Adjacent pills in a 4-char row should use compact 2-tier alternating vertical stagger
  assert.ok(Math.abs(topRowPills[1].y - topRowPills[0].y) >= 14, `Expected alternating 2-tier stagger on dense row (y0=${topRowPills[0].y.toFixed(1)}, y1=${topRowPills[1].y.toFixed(1)})`);
});

test('Fix 5: custom tall sheet-ghost with explicit partRole="eyes" and ellipse mouth inside partRole="head" never gets a duplicate procedural mouth overlay', () => {
  const noop = () => {};
  const makeGrad = () => ({ addColorStop: noop });
  const filledColors: string[] = [];
  let curFill: unknown = '#000';
  const ctx: Record<string, unknown> = {
    canvas: { width: 1280, height: 720 },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    get fillStyle() { return curFill; },
    set fillStyle(v: unknown) { curFill = v; },
    strokeStyle: '#000',
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    transform: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    clip: noop,
    setLineDash: noop,
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    measureText: (txt: string) => ({ width: txt.length * 8, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
    fillRect: noop,
    strokeRect: noop,
    fill: () => {
      if (typeof curFill === 'string') filledColors.push(curFill.toLowerCase());
    },
    stroke: noop,
    fillText: noop,
    strokeText: noop,
    drawImage: noop,
  };

  drawBlueprint2dScene({
    ctx: ctx as unknown as CanvasRenderingContext2D,
    width: 1280,
    height: 720,
    shot: {
      narration: 'Boo! Ghost speaks',
      dialogue: 'Boo!',
      durationSec: 4,
      background: 'blank_canvas',
      characters: [
        {
          characterId: 'ghost_shot9',
          name: 'Ghost',
          style: 'custom',
          autoLimbs: true,
          action: 'talking',
          facialExpression: 'happy',
          mouthMode: 'auto_lipsync',
          customShapes: [
            // Tall sheet-ghost body tagged as partRole: "head" (cy: -10, ry: 38)
            { partRole: 'head', kind: 'ellipse', x: 0, y: -10, cx: 0, cy: -10, rx: 20, ry: 38, fill: '#f1f5f9' },
            // Explicit partRole: "eyes" near the top of the sheet (y: -30)
            { partRole: 'eyes', kind: 'circle', cx: -7, cy: -30, r: 4, fill: '#0f172a' },
            { partRole: 'eyes', kind: 'circle', cx: 7, cy: -30, r: 4, fill: '#0f172a' },
            // Custom mouth ellipse inside partRole: "head" (above sheet midpoint -10, but BELOW eyes -30!)
            // Also carries x/y alongside cx/cy/rx/ry to verify ellipse sizing fallback.
            { partRole: 'head', kind: 'ellipse', x: 0, y: -16, cx: 0, cy: -16, rx: 7, ry: 9, fill: '#312e81' },
          ],
        },
      ],
    } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
    driverState: { intensity: 0.6, beatPulse: 0, energy: 0.6, mouthOpenness: 0.65, viseme: 'aa' } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.3,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#38bdf8',
    metallicAccent: '#fde68a',
  });

  // Ghost's own custom mouth MUST render
  assert.ok(filledColors.includes('#312e81'), 'Ghost custom ellipse mouth (#312e81) should render');
  // Procedural mouth cavity colors from drawCharacterFace MUST NOT render on top
  const proceduralMouthFills = filledColors.filter((c) =>
    ['#7f1d1d', '#991b1b', '#5c1414', '#450a0a', '#dc2626', '#ef4444', '#f87171', '#fb7185', '#e11d48', '#2a0e12', '#3f1116'].includes(c),
  );
  assert.equal(
    proceduralMouthFills.length,
    0,
    `Expected zero duplicate procedural mouth fills on custom ghost, found: ${proceduralMouthFills.join(', ')}`,
  );
});

test('Leftovers: tall HUD card drop-shadow stays in hud_overlay above characters, and explicit custom partRole="mouth" is never replaced with hardcoded cartoon mouth', () => {
  const noop = () => {};
  const makeGrad = () => ({ addColorStop: noop });
  const drawOrder: string[] = [];
  let curFill: unknown = '#000';
  const ctx: Record<string, unknown> = {
    canvas: { width: 1280, height: 720 },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    get fillStyle() { return curFill; },
    set fillStyle(v: unknown) { curFill = v; },
    strokeStyle: '#000',
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    transform: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    clip: noop,
    setLineDash: noop,
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    measureText: (txt: string) => ({ width: txt.length * 8, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
    fillRect: noop,
    strokeRect: noop,
    fill: () => {
      if (typeof curFill === 'string') drawOrder.push(curFill.toLowerCase());
    },
    stroke: noop,
    fillText: noop,
    strokeText: noop,
    drawImage: noop,
  };

  drawBlueprint2dScene({
    ctx: ctx as unknown as CanvasRenderingContext2D,
    width: 1280,
    height: 720,
    shot: {
      narration: 'Tall HUD card and custom mouth test',
      durationSec: 4,
      background: 'blank_canvas',
      backgroundShapes: [
        { kind: 'rounded_rect', x: 51, y: 63, w: 34, h: 32, borderRadius: 16, fill: '#000000', opacity: 0.35, anchor: 'center' },
        { kind: 'rounded_rect', x: 50, y: 62, w: 34, h: 32, borderRadius: 16, fill: '#1e293b', anchor: 'center', layer: 'hud_overlay' },
        { kind: 'text', x: 50, y: 54, text: 'Ready', fontSize: 18, color: '#f8fafc' },
        { kind: 'polygon', points: [[48.5, 62.5], [48.5, 67.5], [52.5, 65]], fill: '#ffffff' },
      ],
      characters: [
        {
          characterId: 'custom_mouth_hero',
          x: 0.5,
          y: 0.8,
          style: 'custom',
          action: 'talking',
          facialExpression: 'laughing',
          customShapes: [
            { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 12, w: 30, h: 42, fill: '#f97316' },
            { partRole: 'head', kind: 'circle', x: 0, y: -28, r: 16, fill: '#e0f2fe' },
            { partRole: 'eyes', kind: 'circle', cx: -6, cy: -31, r: 2.5, fill: '#0f172a' },
            { partRole: 'eyes', kind: 'circle', cx: 6, cy: -31, r: 2.5, fill: '#0f172a' },
            { partRole: 'mouth', kind: 'ellipse', cx: 0, cy: -22, rx: 5, ry: 3.5, fill: '#06b6d4' },
          ],
        },
      ],
    } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
    driverState: { intensity: 0.6, beatPulse: 0, energy: 0.6, mouthOpenness: 0.7, viseme: 'aa' } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.25,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#38bdf8',
    metallicAccent: '#fde68a',
  });

  const charIdx = drawOrder.indexOf('#f97316');
  const shadowIdx = drawOrder.indexOf('#000000');
  const cardIdx = drawOrder.indexOf('#1e293b');
  const polyIdx = drawOrder.indexOf('#ffffff');
  assert.ok(charIdx >= 0 && shadowIdx > charIdx, `Tall HUD card shadow (${shadowIdx}) must stay in hud_overlay above character (${charIdx})`);
  assert.ok(cardIdx > shadowIdx && polyIdx > cardIdx, `Card (${cardIdx}) and interior polygon (${polyIdx}) must draw after shadow (${shadowIdx})`);
  assert.ok(drawOrder.includes('#06b6d4'), 'Explicit custom partRole="mouth" (#06b6d4) must render');
  assert.ok(!drawOrder.includes('#7f1d1d') && !drawOrder.includes('#f43f5e'), 'Must NOT replace explicit custom partRole="mouth" with hardcoded cartoon laughing mouth');
});

test('Bug 1: SVG path horns without x/y stay aligned with ellipse head under cameraKeyframes zoom and parallaxSpeed', () => {
  const width = 1280;
  const height = 720;
  type Mat = [number, number, number, number, number, number];
  const mul = (a: Mat, b: Mat): Mat => [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
  const applyPt = (m: Mat, x: number, y: number) => ({
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5],
  });
  const noop = () => {};
  const makeGrad = () => ({ addColorStop: noop });
  const runScene = (zoom: number) => {
    let curMat: Mat = [1, 0, 0, 1, 0, 0];
    const stack: Mat[] = [];
    let fillStyle: unknown = '#000';
    let lastEllipseCenter: { x: number; y: number } | null = null;
    let lastPathAnchor: { x: number; y: number } | null = null;
    const ctx: Record<string, unknown> = {
      canvas: { width, height },
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      font: '16px sans-serif',
      textAlign: 'center',
      textBaseline: 'middle',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      get fillStyle() { return fillStyle; },
      set fillStyle(v: unknown) { fillStyle = v; },
      strokeStyle: '#000',
      save: () => { stack.push([...curMat] as Mat); },
      restore: () => { const prev = stack.pop(); if (prev) curMat = prev; },
      translate: (dx: number, dy: number) => { curMat = mul(curMat, [1, 0, 0, 1, dx, dy]); },
      rotate: (rad: number) => {
        const c = Math.cos(rad), s = Math.sin(rad);
        curMat = mul(curMat, [c, s, -s, c, 0, 0]);
      },
      scale: (sx: number, sy: number) => { curMat = mul(curMat, [sx, 0, 0, sy, 0, 0]); },
      transform: (a: number, b: number, c: number, d: number, e: number, f: number) => {
        curMat = mul(curMat, [a, b, c, d, e, f]);
      },
      getTransform: () => ({ a: curMat[0], b: curMat[1], c: curMat[2], d: curMat[3], e: curMat[4], f: curMat[5] }),
      clearRect: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: (x: number, y: number) => {
        if (fillStyle === '#fef08a') lastPathAnchor = applyPt(curMat, x, y);
      },
      lineTo: noop,
      quadraticCurveTo: noop,
      bezierCurveTo: noop,
      arc: noop,
      arcTo: noop,
      ellipse: (x: number, y: number) => {
        if (fillStyle === '#334155') lastEllipseCenter = applyPt(curMat, x, y);
      },
      rect: noop,
      roundRect: noop,
      clip: noop,
      setLineDash: noop,
      createLinearGradient: makeGrad,
      createRadialGradient: makeGrad,
      measureText: (txt: string) => ({ width: txt.length * 8, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
      fillRect: noop,
      strokeRect: noop,
      fill: () => {
        if (fillStyle === '#fef08a' && !lastPathAnchor) lastPathAnchor = applyPt(curMat, 60, 50);
      },
      stroke: noop,
      fillText: noop,
      strokeText: noop,
      drawImage: noop,
    };
    drawBlueprint2dScene({
      ctx: ctx as unknown as CanvasRenderingContext2D,
      width,
      height,
      shot: {
        narration: 'Buffalo zoom test',
        durationSec: 4,
        background: 'blank_canvas',
        cameraKeyframes: [
          { t: 0, x: 50, y: 50, zoom },
          { t: 1, x: 50, y: 50, zoom },
        ],
        backgroundShapes: [
          { kind: 'ellipse', cx: 60, cy: 50, rx: 10, ry: 8, fill: '#334155', parallaxSpeed: 0.85 },
          { kind: 'path', d: 'M 60 50 L 70 40 L 60 44 Z', fill: '#fef08a', parallaxSpeed: 0.85 },
        ],
      } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
      driverState: { intensity: 0.2, beatPulse: 0, energy: 0.2 } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
      globalSec: 1.0,
      localSec: 1.0,
      sceneProgress: 0.5,
      primaryBg: '#0f172a',
      secondaryBg: '#1e293b',
      accentColor: '#38bdf8',
      metallicAccent: '#fde68a',
    });
    assert.ok(lastEllipseCenter && lastPathAnchor, `Expected both ellipse and path horn to render at zoom=${zoom}`);
    return {
      dx: (lastPathAnchor as { x: number; y: number }).x - (lastEllipseCenter as { x: number; y: number }).x,
      dy: (lastPathAnchor as { x: number; y: number }).y - (lastEllipseCenter as { x: number; y: number }).y,
    };
  };

  const base = runScene(1.0);
  const zoomed = runScene(1.3);
  assert.ok(
    Math.abs(zoomed.dx - base.dx) < 25 && Math.abs(zoomed.dy - base.dy) < 25,
    `Expected path horn to track ellipse head under zoom without top-left drift (base=${base.dx.toFixed(1)},${base.dy.toFixed(1)} vs zoomed=${zoomed.dx.toFixed(1)},${zoomed.dy.toFixed(1)})`,
  );
});

test('Bug 2: Zoomed cameraKeyframes pan draws backgroundShapes once (no 3-copy edge wrapping), while orbit360 keeps seamless wrap', () => {
  const width = 1280;
  const height = 720;
  const countFaceDraws = (shotExtra: Record<string, unknown>) => {
    let faceFillCount = 0;
    let fillStyle: unknown = '#000';
    const noop = () => {};
    const makeGrad = () => ({ addColorStop: noop });
    const ctx: Record<string, unknown> = {
      canvas: { width, height },
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      font: '16px sans-serif',
      textAlign: 'center',
      textBaseline: 'middle',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      get fillStyle() { return fillStyle; },
      set fillStyle(v: unknown) { fillStyle = v; },
      strokeStyle: '#000',
      save: noop,
      restore: noop,
      translate: noop,
      rotate: noop,
      scale: noop,
      transform: noop,
      clearRect: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      quadraticCurveTo: noop,
      bezierCurveTo: noop,
      arc: noop,
      arcTo: noop,
      ellipse: noop,
      rect: noop,
      roundRect: noop,
      clip: noop,
      setLineDash: noop,
      createLinearGradient: makeGrad,
      createRadialGradient: makeGrad,
      measureText: (txt: string) => ({ width: txt.length * 8, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
      fillRect: noop,
      strokeRect: noop,
      fill: () => { if (fillStyle === '#eab308') faceFillCount++; },
      stroke: noop,
      fillText: noop,
      strokeText: noop,
      drawImage: noop,
    };
    drawBlueprint2dScene({
      ctx: ctx as unknown as CanvasRenderingContext2D,
      width,
      height,
      shot: {
        narration: 'Close-up pan test',
        durationSec: 4,
        background: 'blank_canvas',
        backgroundShapes: [
          { kind: 'circle', cx: 50, cy: 50, r: 22, fill: '#eab308', parallaxSpeed: 0.85 },
        ],
        ...shotExtra,
      } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
      driverState: { intensity: 0.2, beatPulse: 0, energy: 0.2 } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
      globalSec: 1.0,
      localSec: 1.0,
      sceneProgress: 0.5,
      primaryBg: '#0f172a',
      secondaryBg: '#1e293b',
      accentColor: '#38bdf8',
      metallicAccent: '#fde68a',
    });
    return faceFillCount;
  };

  const panDraws = countFaceDraws({
    cameraKeyframes: [
      { t: 0, x: 46, y: 50, zoom: 1.14 },
      { t: 1, x: 54, y: 50, zoom: 1.14 },
    ],
  });
  assert.equal(panDraws, 1, `Expected close-up pan/zoom shape to draw exactly once without tiling, got ${panDraws}`);

  const orbitDraws = countFaceDraws({
    cameraMove: 'orbit360',
    cameraAngle: 'orbit360',
  });
  assert.equal(orbitDraws, 3, `Expected orbit360 camera to preserve 3-copy seamless parallax wrapping, got ${orbitDraws}`);
});

test('Bug 3: Traveling custom character stays uniformly scaled (no non-uniform shear) during fromX -> toX run', () => {
  const width = 1280;
  const height = 720;
  type Mat = [number, number, number, number, number, number];
  const mul = (a: Mat, b: Mat): Mat => [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
  let curMat: Mat = [1, 0, 0, 1, 0, 0];
  const stack: Mat[] = [];
  let fillStyle: unknown = '#000';
  let torsoSkewDot: number | null = null;
  let capeSkewDot: number | null = null;
  const noop = () => {};
  const makeGrad = () => ({ addColorStop: noop });
  const ctx: Record<string, unknown> = {
    canvas: { width, height },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    get fillStyle() { return fillStyle; },
    set fillStyle(v: unknown) { fillStyle = v; },
    strokeStyle: '#000',
    save: () => { stack.push([...curMat] as Mat); },
    restore: () => { const prev = stack.pop(); if (prev) curMat = prev; },
    translate: (dx: number, dy: number) => {
      if (Number.isFinite(dx) && Number.isFinite(dy)) curMat = mul(curMat, [1, 0, 0, 1, dx, dy]);
    },
    rotate: (rad: number) => {
      if (!Number.isFinite(rad)) return;
      const c = Math.cos(rad), s = Math.sin(rad);
      curMat = mul(curMat, [c, s, -s, c, 0, 0]);
    },
    scale: (sx: number, sy: number) => {
      if (Number.isFinite(sx) && Number.isFinite(sy)) curMat = mul(curMat, [sx, 0, 0, sy, 0, 0]);
    },
    transform: (a: number, b: number, c: number, d: number, e: number, f: number) => {
      if ([a, b, c, d, e, f].every(Number.isFinite)) curMat = mul(curMat, [a, b, c, d, e, f]);
    },
    getTransform: () => ({ a: curMat[0], b: curMat[1], c: curMat[2], d: curMat[3], e: curMat[4], f: curMat[5] }),
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    clip: noop,
    setLineDash: noop,
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    measureText: (txt: string) => ({ width: txt.length * 8, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
    fillRect: noop,
    strokeRect: noop,
    fill: () => {
      // Normalized dot product of local X axis (a,b) and Y axis (c,d): 0 = strictly orthogonal (zero skew/shear)
      const normX = Math.hypot(curMat[0], curMat[1]) || 1;
      const normY = Math.hypot(curMat[2], curMat[3]) || 1;
      const dot = Math.abs((curMat[0] * curMat[2] + curMat[1] * curMat[3]) / (normX * normY));
      if (fillStyle === '#dc2626') torsoSkewDot = dot;
      if (fillStyle === '#7c3aed') capeSkewDot = dot;
    },
    stroke: noop,
    fillText: noop,
    strokeText: noop,
    drawImage: noop,
  };

  drawBlueprint2dScene({
    ctx: ctx as unknown as CanvasRenderingContext2D,
    width,
    height,
    shot: {
      narration: 'Hero runs across the village',
      durationSec: 4,
      background: 'blank_canvas',
      characters: [
        {
          characterId: 'rakshak',
          style: 'custom',
          action: 'running',
          facing: 'right',
          fromX: 0.2,
          toX: 0.55,
          y: 0.8,
          customShapes: [
            { partRole: 'cape', kind: 'rounded_rect', x: -8, y: 18, w: 18, h: 48, fill: '#7c3aed' },
            { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 12, w: 28, h: 44, fill: '#dc2626' },
            { partRole: 'head', kind: 'circle', x: 0, y: -28, r: 16, fill: '#f1c27d' },
            { partRole: 'left_arm', kind: 'rounded_rect', x: -16, y: 12, w: 10, h: 32, fill: '#f1c27d' },
            { partRole: 'right_arm', kind: 'rounded_rect', x: 16, y: 12, w: 10, h: 32, fill: '#f1c27d' },
          ],
        },
      ],
    } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
    driverState: { intensity: 0.3, beatPulse: 0, energy: 0.3 } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#38bdf8',
    metallicAccent: '#fde68a',
  });

  assert.ok(torsoSkewDot !== null, 'Expected traveling custom torso to render');
  assert.ok(
    (torsoSkewDot as number) < 0.02,
    `Expected zero affine skew on traveling custom torso axes, got normalized dot=${(torsoSkewDot as number).toFixed(4)}`,
  );
  assert.ok(capeSkewDot !== null && (capeSkewDot as number) < 0.08, `Expected cape to stay nearly orthogonal, got ${capeSkewDot}`);
});

test('GA4 trackEvent is offline-safe and forwards events when window.gtag exists', () => {
  // No window in Node test environment — must not throw
  assert.doesNotThrow(() => trackEvent('blueprint_uploaded', { shots: 3 }));

  const calls: unknown[][] = [];
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    gtag: (...args: unknown[]) => {
      calls.push(args);
    },
  };
  try {
    trackEvent('sample_blueprint_downloaded', { version: 'v4.4' });
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], ['event', 'sample_blueprint_downloaded', { version: 'v4.4' }]);

    (globalThis as { window?: unknown }).window = {
      gtag: () => {
        throw new Error('blocked');
      },
    };
    assert.doesNotThrow(() => trackEvent('audio_uploaded', { duration_sec: 12 }));
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('Front-facing custom rig without views.side stays upright during horizontal travel, while facing:"right" still leans forward', () => {
  const measureTorsoAngleDeg = (facing: 'front' | 'right') => {
    const noop = () => {};
    const makeGrad = () => ({ addColorStop: noop });
    let curMat: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
    const stack: Array<[number, number, number, number, number, number]> = [];
    const mul = (m: [number, number, number, number, number, number]) => {
      curMat = [
        curMat[0] * m[0] + curMat[2] * m[1],
        curMat[1] * m[0] + curMat[3] * m[1],
        curMat[0] * m[2] + curMat[2] * m[3],
        curMat[1] * m[2] + curMat[3] * m[3],
        curMat[0] * m[4] + curMat[2] * m[5] + curMat[4],
        curMat[1] * m[4] + curMat[3] * m[5] + curMat[5],
      ];
    };
    let fillStyle: unknown = '#000';
    let torsoAngleDeg: number | null = null;
    const ctx: Record<string, unknown> = {
      canvas: { width: 1080, height: 1920 },
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      font: '16px sans-serif',
      textAlign: 'center',
      textBaseline: 'middle',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      get fillStyle() { return fillStyle; },
      set fillStyle(v: unknown) { fillStyle = v; },
      strokeStyle: '#000',
      save: () => { stack.push([...curMat] as [number, number, number, number, number, number]); },
      restore: () => { const p = stack.pop(); if (p) curMat = p; },
      translate: (x: number, y: number) => { mul([1, 0, 0, 1, Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0]); },
      rotate: (rad: number) => {
        const r = Number.isFinite(rad) ? rad : 0;
        const c = Math.cos(r);
        const s = Math.sin(r);
        mul([c, s, -s, c, 0, 0]);
      },
      scale: (sx: number, sy: number) => { mul([Number.isFinite(sx) ? sx : 1, 0, 0, Number.isFinite(sy) ? sy : 1, 0, 0]); },
      transform: (a: number, b: number, c: number, d: number, e: number, f: number) => {
        mul([
          Number.isFinite(a) ? a : 1,
          Number.isFinite(b) ? b : 0,
          Number.isFinite(c) ? c : 0,
          Number.isFinite(d) ? d : 1,
          Number.isFinite(e) ? e : 0,
          Number.isFinite(f) ? f : 0,
        ]);
      },
      clearRect: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      arc: noop,
      arcTo: noop,
      ellipse: noop,
      rect: noop,
      quadraticCurveTo: noop,
      bezierCurveTo: noop,
      roundRect: noop,
      clip: noop,
      setLineDash: noop,
      createLinearGradient: makeGrad,
      createRadialGradient: makeGrad,
      measureText: (txt: string) => ({ width: txt.length * 8, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
      fillRect: noop,
      strokeRect: noop,
      fill: () => {
        if (fillStyle === '#dc2626') {
          torsoAngleDeg = (Math.atan2(curMat[1], curMat[0]) * 180) / Math.PI;
        }
      },
      stroke: noop,
      fillText: noop,
      strokeText: noop,
      drawImage: noop,
    };

    drawBlueprint2dScene({
      ctx: ctx as unknown as CanvasRenderingContext2D,
      width: 1080,
      height: 1920,
      shot: {
        narration: 'Travel test',
        durationSec: 4,
        background: 'blank_canvas',
        characters: [
          {
            characterId: 'rakshak_upright_test',
            style: 'custom',
            action: 'idle',
            facing,
            fromX: 0.2,
            toX: 0.55,
            y: 0.8,
            customShapes: [
              { partRole: 'left_leg', kind: 'rounded_rect', x: -8, y: 58, w: 10, h: 24, fill: '#1e3a8a' },
              { partRole: 'right_leg', kind: 'rounded_rect', x: 8, y: 58, w: 10, h: 24, fill: '#1e3a8a' },
              { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 12, w: 28, h: 44, fill: '#dc2626' },
              { partRole: 'head', kind: 'circle', x: 0, y: -28, r: 16, fill: '#f1c27d' },
            ],
          },
        ],
      } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
      driverState: {
        intensity: 0.3,
        beatPulse: 0,
        energy: 0.3,
        energyPulse: 0,
        mouthOpenness: 0,
        headTiltRad: 0,
        gestureBoost: 0,
        cameraZoomPulse: 0,
      } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
      globalSec: 1.0,
      localSec: 1.0,
      sceneProgress: 0.5,
      primaryBg: '#0f172a',
      secondaryBg: '#1e293b',
      accentColor: '#38bdf8',
      metallicAccent: '#fde68a',
    });
    assert.ok(torsoAngleDeg !== null, `Expected torso to render for facing=${facing}`);
    return torsoAngleDeg as number;
  };

  const frontAngle = measureTorsoAngleDeg('front');
  const sideAngle = measureTorsoAngleDeg('right');
  assert.ok(
    Math.abs(frontAngle) < 2.0,
    `Expected front-facing custom rig without views.side to stay upright (<2° lean), got ${frontAngle.toFixed(2)}°`,
  );
  assert.ok(
    Math.abs(sideAngle) > 2.5,
    `Expected facing:"right" custom rig to keep forward travel lean (>2.5°), got ${sideAngle.toFixed(2)}°`,
  );
});

test('validateAndAutoFixBlueprint emits smart non-blocking warnings on gaon-ka-rakshak-2.5d JSON with zero errors', () => {
  const raw = readFileSync('public/assets/aistudio/gaon-ka-rakshak-2.5d_70f9a1d4.json', 'utf8');
  const report = validateAndAutoFixBlueprint(raw);
  assert.equal(report.ok, true, `Expected zero blocking errors, got: ${JSON.stringify(report.errors)}`);
  const codes = new Set(report.warnings.map((w) => w.code));
  assert.ok(codes.has('FACE_PARTS_IN_DECOR'), `Missing FACE_PARTS_IN_DECOR warning; got ${[...codes].join(',')}`);
  assert.ok(codes.has('CAMERA_KEYFRAMES_CONFLICT'), `Missing CAMERA_KEYFRAMES_CONFLICT warning; got ${[...codes].join(',')}`);
  assert.ok(codes.has('DUPLICATE_CAMERA_KEYFRAMES'), `Missing DUPLICATE_CAMERA_KEYFRAMES warning; got ${[...codes].join(',')}`);
  assert.ok(codes.has('FRONT_ONLY_HORIZONTAL_TRAVEL'), `Missing FRONT_ONLY_HORIZONTAL_TRAVEL warning; got ${[...codes].join(',')}`);
  assert.ok(codes.has('LETTERBOX_CLIPS_FOREGROUND'), `Missing LETTERBOX_CLIPS_FOREGROUND warning; got ${[...codes].join(',')}`);
});

test('Unnamed wide mid-stage classroom board and its chalk texts stay strictly behind standing character while top header pill stays in hud_overlay', () => {
  const noop = () => {};
  const makeGrad = () => ({ addColorStop: noop });
  const drawEvents: string[] = [];
  let fillStyle: unknown = '#000';
  const ctx: Record<string, unknown> = {
    canvas: { width: 1080, height: 1920 },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '24px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    get fillStyle() { return fillStyle; },
    set fillStyle(v: unknown) { fillStyle = v; },
    strokeStyle: '#000',
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    transform: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    roundRect: noop,
    clip: noop,
    setLineDash: noop,
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    measureText: (txt: string) => ({ width: txt.length * 10, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 4 }),
    fillRect: noop,
    strokeRect: noop,
    fill: () => {
      if (typeof fillStyle === 'string') drawEvents.push(`fill:${fillStyle.toLowerCase()}`);
    },
    stroke: noop,
    fillText: (txt: string) => { drawEvents.push(`text:${txt}`); },
    strokeText: noop,
    drawImage: noop,
  };

  drawBlueprint2dScene({
    ctx: ctx as unknown as CanvasRenderingContext2D,
    width: 1080,
    height: 1920,
    shot: {
      narration: 'पढ़ाई की वीडियो के लिए लड़की और क्लासरूम।',
      durationSec: 6,
      background: 'blank_canvas',
      backgroundShapes: [
        // Top header badge pill (stays in hud_overlay above character)
        { kind: 'rounded_rect', x: 50, y: 18, w: 38, h: 5, borderRadius: 12, fill: '#f472b6', anchor: 'center' },
        { kind: 'text', x: 50, y: 18, text: 'क्लासरूम', fontSize: 18, fill: '#1e1b4b' },
        // Unnamed wide mid-stage classroom blackboard (NO id, NO layer:"background")
        { kind: 'rounded_rect', x: 50, y: 56, w: 86, h: 25, borderRadius: 4, fill: '#14532d', stroke: '#78350f', strokeWidth: 4, anchor: 'center' },
        { kind: 'text', x: 50, y: 52, text: 'अ आ इ | A B C', fontSize: 22, fill: '#f8fafc' },
        { kind: 'text', x: 50, y: 61, text: '2 + 3 = 5', fontSize: 20, fill: '#fde68a' },
      ],
      characters: [
        {
          characterId: 'girl',
          name: 'Girl',
          style: 'custom',
          x: 0.5,
          y: 0.80,
          customShapes: [
            { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 10, w: 30, h: 46, fill: '#7c3aed' },
            { partRole: 'head', kind: 'circle', x: 0, y: -28, r: 16, fill: '#f5c7a5' },
          ],
        },
      ],
    } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
    driverState: {
      intensity: 0.2,
      beatPulse: 0,
      energy: 0.2,
      energyPulse: 0,
      mouthOpenness: 0,
      headTiltRad: 0,
      gestureBoost: 0,
      cameraZoomPulse: 0,
    } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    primaryBg: '#fef3c7',
    secondaryBg: '#fde68a',
    accentColor: '#f59e0b',
    metallicAccent: '#fde68a',
  });

  const boardIdx = drawEvents.indexOf('fill:#14532d');
  const chalk1Idx = drawEvents.indexOf('text:अ आ इ | A B C');
  const chalk2Idx = drawEvents.indexOf('text:2 + 3 = 5');
  const girlIdx = drawEvents.indexOf('fill:#7c3aed');
  const topPillIdx = drawEvents.indexOf('fill:#f472b6');

  assert.ok(boardIdx >= 0 && girlIdx >= 0, 'Both green board and Girl torso must render');
  assert.ok(boardIdx < girlIdx, `Green board (${boardIdx}) must render strictly BEFORE Girl torso (${girlIdx})`);
  assert.ok(chalk1Idx >= 0 && chalk1Idx < girlIdx, `Chalk text 1 (${chalk1Idx}) must render behind Girl (${girlIdx})`);
  assert.ok(chalk2Idx >= 0 && chalk2Idx < girlIdx, `Chalk text 2 (${chalk2Idx}) must render behind Girl (${girlIdx})`);
  assert.ok(topPillIdx > girlIdx, `Top header pill (${topPillIdx}) should remain in hud_overlay above Girl (${girlIdx})`);
});

test('Character name pills render AFTER hud_overlay cards so overlay pills never hide character names', () => {
  const drawEvents: string[] = [];
  const noop = () => {};
  const makeGrad = () => ({ addColorStop: noop });
  let fillStyle: unknown = '#000';
  const ctx: Record<string, unknown> = {
    canvas: { width: 1080, height: 1920 },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '24px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    get fillStyle() { return fillStyle; },
    set fillStyle(v: unknown) { fillStyle = v; },
    strokeStyle: '#000',
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    transform: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    roundRect: noop,
    clip: noop,
    setLineDash: noop,
    createLinearGradient: makeGrad,
    createRadialGradient: makeGrad,
    measureText: (txt: string) => ({ width: txt.length * 10, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 4 }),
    fillRect: noop,
    strokeRect: noop,
    fill: () => {
      if (typeof fillStyle === 'string') drawEvents.push(`fill:${fillStyle.toLowerCase()}`);
    },
    stroke: noop,
    fillText: (txt: string) => { drawEvents.push(`text:${txt}`); },
    strokeText: noop,
    drawImage: noop,
  };

  drawBlueprint2dScene({
    ctx: ctx as unknown as CanvasRenderingContext2D,
    width: 1080,
    height: 1920,
    shot: {
      narration: 'Meera format demo',
      durationSec: 4,
      background: 'blank_canvas',
      backgroundShapes: [
        { kind: 'rounded_rect', x: 50, y: 49, w: 20, h: 14, borderRadius: 8, fill: '#0ea5e9', layer: 'hud_overlay', anchor: 'center' },
        { kind: 'text', x: 50, y: 49, text: '4:5', fontSize: 22, fill: '#ffffff', layer: 'hud_overlay' },
      ],
      characters: [
        {
          characterId: 'meera',
          name: 'Meera',
          style: 'custom',
          x: 0.5,
          y: 0.84,
          scale: 0.66,
          customShapes: [
            { partRole: 'torso', kind: 'rounded_rect', x: 0, y: 10, w: 30, h: 46, fill: '#db2777' },
            { partRole: 'head', kind: 'circle', x: 0, y: -28, r: 16, fill: '#f5c7a5' },
          ],
        },
      ],
    } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
    driverState: {
      intensity: 0.2,
      beatPulse: 0,
      energy: 0.2,
      energyPulse: 0,
      mouthOpenness: 0,
      headTiltRad: 0,
      gestureBoost: 0,
      cameraZoomPulse: 0,
    } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#f59e0b',
    metallicAccent: '#fde68a',
  });

  const cardIdx = drawEvents.indexOf('fill:#0ea5e9');
  const cardTextIdx = drawEvents.indexOf('text:4:5');
  const namePillTextIdx = drawEvents.indexOf('text:Meera');

  assert.ok(cardIdx >= 0 && cardTextIdx >= 0, 'hud_overlay card and label must render');
  assert.ok(namePillTextIdx >= 0, 'Character name pill "Meera" must render');
  assert.ok(
    namePillTextIdx > cardIdx && namePillTextIdx > cardTextIdx,
    `Name pill "Meera" (${namePillTextIdx}) must render strictly AFTER hud_overlay card (${cardIdx}) and label (${cardTextIdx})`,
  );
});

test('validateAndAutoFixBlueprint warns on overlaps, missing dialogueTurns, copy-pasted limb keyframes, and compacts ellipse sync noise', () => {
  const raw = readFileSync('public/assets/aistudio/omniflow-studio-intro-pro_323993e8.json', 'utf8');
  const report = validateAndAutoFixBlueprint(raw);
  assert.equal(report.ok, true, `Expected zero blocking errors, got: ${JSON.stringify(report.errors)}`);
  const codes = new Set(report.warnings.map((w) => w.code));
  assert.ok(codes.has('CARD_OVERLAPS_CHARACTER'), `Missing CARD_OVERLAPS_CHARACTER; got ${[...codes].join(',')}`);
  assert.ok(codes.has('DIALOGUE_MODE_MISSING_TURNS'), `Missing DIALOGUE_MODE_MISSING_TURNS; got ${[...codes].join(',')}`);
  assert.ok(
    codes.has('DUPLICATE_PART_KEYFRAMES_OVERRIDE_ACTION'),
    `Missing DUPLICATE_PART_KEYFRAMES_OVERRIDE_ACTION; got ${[...codes].join(',')}`,
  );
  assert.ok(
    report.autoFixes.length <= 10,
    `Expected noisy ellipse autofixes to be compacted (<=10 entries), got ${report.autoFixes.length}`,
  );
});

test('validateAndAutoFixBlueprint flags shape overload, low-contrast textOutline, and edge zoom clip risk on pitru-dosh blueprint', () => {
  const raw = readFileSync('public/assets/aistudio/pitru-dosh-faceless-blueprint_55fddd91.json', 'utf8');
  const report = validateAndAutoFixBlueprint(raw);
  assert.equal(report.ok, true, `Expected zero blocking errors, got: ${JSON.stringify(report.errors)}`);
  const codes = new Set(report.warnings.map((w) => w.code));
  assert.ok(codes.has('HIGH_SHAPE_BUDGET'), `Missing HIGH_SHAPE_BUDGET; got ${[...codes].join(',')}`);
  assert.ok(
    codes.has('LOW_CONTRAST_TEXT_OUTLINE'),
    `Missing LOW_CONTRAST_TEXT_OUTLINE; got ${[...codes].join(',')}`,
  );
  assert.ok(codes.has('EDGE_ZOOM_CLIP_RISK'), `Missing EDGE_ZOOM_CLIP_RISK; got ${[...codes].join(',')}`);
});

test('Thin segmented top progress bars stay locked in screen-space HUD outside camera zoom', () => {
  const noop = () => {};
  const scaleEvents: Array<{ sx: number; fill: string }> = [];
  const scaleStack: number[] = [1];
  let fillStyle: unknown = '#000000';
  const ctx = {
    canvas: { width: 1080, height: 1920 },
    save: () => {
      scaleStack.push(scaleStack[scaleStack.length - 1]);
    },
    restore: () => {
      if (scaleStack.length > 1) scaleStack.pop();
    },
    translate: noop,
    rotate: noop,
    scale: (sx: number) => {
      scaleStack[scaleStack.length - 1] *= sx;
    },
    transform: noop,
    setTransform: noop,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    clip: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    measureText: (txt: string) => ({ width: Math.max(12, txt.length * 12) }),
    set fillStyle(v: unknown) {
      fillStyle = v;
    },
    get fillStyle() {
      return fillStyle;
    },
    strokeStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    font: '24px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    fillRect: noop,
    strokeRect: noop,
    fill: () => {
      if (typeof fillStyle === 'string') {
        scaleEvents.push({ sx: Number(scaleStack[scaleStack.length - 1].toFixed(3)), fill: fillStyle.toLowerCase() });
      }
    },
    stroke: noop,
    fillText: noop,
    strokeText: noop,
    drawImage: noop,
    setLineDash: noop,
    arcTo: noop,
  };

  drawBlueprint2dScene({
    ctx: ctx as unknown as CanvasRenderingContext2D,
    width: 1080,
    height: 1920,
    shot: {
      narration: 'Zoomed shot with segmented progress bar',
      durationSec: 4,
      background: 'blank_canvas',
      cameraKeyframes: [
        { t: 0, x: 50, y: 50, zoom: 1.15 },
        { t: 1, x: 50, y: 50, zoom: 1.15 },
      ],
      backgroundShapes: [
        { kind: 'rounded_rect', x: 6.5, y: 4, w: 6.8, h: 0.55, fill: '#f59e0b' },
        { kind: 'circle', cx: 50, cy: 50, r: 10, fill: '#10b981' },
      ],
      characters: [],
    } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
    driverState: {
      intensity: 0.2,
      beatPulse: 0,
      energy: 0.2,
      energyPulse: 0,
      mouthOpenness: 0,
      headTiltRad: 0,
      gestureBoost: 0,
      cameraZoomPulse: 0,
    } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
    globalSec: 1.0,
    localSec: 1.0,
    sceneProgress: 0.5,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#f59e0b',
    metallicAccent: '#fde68a',
  });

  const barDraw = scaleEvents.find((e) => e.fill === '#f59e0b');
  const worldDraw = scaleEvents.find((e) => e.fill === '#10b981');
  assert.ok(barDraw, 'Top segmented progress bar must render');
  assert.ok(worldDraw, 'World circle must render');
  assert.equal(barDraw.sx, 1, `Expected top progress bar to stay unzoomed (scale=1), got ${barDraw.sx}`);
  assert.ok(worldDraw.sx > 1.1, `Expected world circle to zoom (>1.1), got ${worldDraw.sx}`);
});

test('Lower-stage polygon hills, temple roofs, and diya bowls are not sliced above captions and back_mid uses stageScale instead of bgScale overscan', () => {
  const noop = () => {};
  const clipStack: Array<{ x: number; y: number; w: number; h: number } | null> = [null];
  const scaleStack: number[] = [1];
  const polyFills: Array<{ fill: string; sx: number; clippedBelow90: boolean }> = [];
  let pendingRect: { x: number; y: number; w: number; h: number } | null = null;
  let fillStyle: unknown = '#000000';
  const ctx = {
    canvas: { width: 1080, height: 1920 },
    save: () => {
      scaleStack.push(scaleStack[scaleStack.length - 1]);
      clipStack.push(clipStack[clipStack.length - 1]);
    },
    restore: () => {
      if (scaleStack.length > 1) scaleStack.pop();
      if (clipStack.length > 1) clipStack.pop();
    },
    translate: noop,
    rotate: noop,
    scale: (sx: number) => {
      scaleStack[scaleStack.length - 1] *= sx;
    },
    transform: noop,
    setTransform: noop,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    clip: () => {
      if (pendingRect) {
        clipStack[clipStack.length - 1] = pendingRect;
        pendingRect = null;
      }
    },
    beginPath: () => {
      pendingRect = null;
    },
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    ellipse: noop,
    rect: (x: number, y: number, w: number, h: number) => {
      pendingRect = { x, y, w, h };
    },
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    measureText: (txt: string) => ({ width: Math.max(12, txt.length * 12) }),
    set fillStyle(v: unknown) {
      fillStyle = v;
    },
    get fillStyle() {
      return fillStyle;
    },
    strokeStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    font: '24px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    fillRect: noop,
    strokeRect: noop,
    fill: () => {
      if (typeof fillStyle === 'string') {
        const activeClip = clipStack[clipStack.length - 1];
        polyFills.push({
          fill: fillStyle.toLowerCase(),
          sx: Number(scaleStack[scaleStack.length - 1].toFixed(3)),
          clippedBelow90: Boolean(activeClip && activeClip.y + activeClip.h < 1920 * 0.9 && activeClip.h > 40),
        });
      }
    },
    stroke: noop,
    fillText: noop,
    strokeText: noop,
    drawImage: noop,
    setLineDash: noop,
    arcTo: noop,
  };

  drawBlueprint2dScene({
    ctx: ctx as unknown as CanvasRenderingContext2D,
    width: 1080,
    height: 1920,
    shot: {
      narration: 'पहला, सूर्य ग्रह और राहु या केतु के अंशों की दूरी।',
      durationSec: 4.18,
      hideCaption: false,
      hideHud: false,
      background: 'blank_canvas',
      cameraKeyframes: [
        { t: 0, x: 50, y: 50, zoom: 1 },
        { t: 1, x: 50, y: 49, zoom: 1.1 },
      ],
      backgroundShapes: [
        {
          kind: 'polygon',
          points: [[0, 100], [0, 75], [50, 79], [100, 77], [100, 100]],
          fill: '#7c2d12',
        },
        {
          kind: 'polygon',
          points: [[0, 100], [0, 84], [50, 83], [100, 84], [100, 100]],
          fill: '#0a0718',
        },
        {
          kind: 'rounded_rect',
          x: 87,
          y: 83,
          w: 12,
          h: 5,
          fill: '#090616',
        },
        {
          kind: 'polygon',
          points: [[80, 80.6], [87, 71], [94, 80.6]],
          fill: '#090617',
        },
        {
          kind: 'polygon',
          points: [[6.2, 93], [11.8, 93], [10.82, 94.19], [7.18, 94.19]],
          fill: '#b45309',
        },
      ],
      characters: [],
    } as Parameters<typeof drawBlueprint2dScene>[0]['shot'],
    driverState: {
      intensity: 0.2,
      beatPulse: 0,
      energy: 0.2,
      energyPulse: 0,
      mouthOpenness: 0,
      headTiltRad: 0,
      gestureBoost: 0,
      cameraZoomPulse: 0,
    } as unknown as Parameters<typeof drawBlueprint2dScene>[0]['driverState'],
    globalSec: 2.0,
    localSec: 0,
    sceneProgress: 0,
    primaryBg: '#0f172a',
    secondaryBg: '#1e293b',
    accentColor: '#f59e0b',
    metallicAccent: '#fde68a',
    brandName: 'OmniFlow Studio',
  });

  // Hills, temple base/roof, and bottom diya bowl must all render unclipped by caption guard
  const hillBack = polyFills.find((p) => p.fill === '#7c2d12');
  const hillFront = polyFills.find((p) => p.fill === '#0a0718');
  const templeBase = polyFills.find((p) => p.fill === '#090616');
  const templeRoof = polyFills.find((p) => p.fill === '#090617');
  const diyaBowl = polyFills.find((p) => p.fill === '#b45309');
  assert.ok(hillBack && hillFront && templeBase && templeRoof && diyaBowl, 'All lower-stage hills, temple parts, and diya bowl must render');
  for (const [label, item] of [
    ['back hill', hillBack],
    ['front hill', hillFront],
    ['temple base', templeBase],
    ['temple roof', templeRoof],
    ['diya bowl', diyaBowl],
  ] as const) {
    assert.equal(item.clippedBelow90, false, `Expected ${label} NOT clipped at ~77% caption height`);
  }
  assert.equal(
    templeBase.sx,
    1,
    `Expected back_mid temple base scale=1.0 at zoom=1.0 (not bgScale overscan), got ${templeBase.sx}`,
  );
  assert.equal(
    templeRoof.sx,
    1,
    `Expected back_mid temple roof scale=1.0 at zoom=1.0 (not bgScale overscan), got ${templeRoof.sx}`,
  );
});


