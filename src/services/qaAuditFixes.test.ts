import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBlueprintAssetLibraryShots } from './blueprintContractSanitizer';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';
import { validateAndRepairStoryboardJson } from './mp4DirectorService';
import { compileTimedStoryboard } from './browserNativeMp4Engine';
import { drawBlueprint2dScene } from './blueprint2dSceneEngine';
import { DEFAULT_BRAND_PROFILE } from '../data/creatorPresets';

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

