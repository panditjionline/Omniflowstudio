import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';
import {
  compileTimedStoryboard,
  estimateBrowserExportMemory,
  resolveBrowserExportDimensions,
} from './browserNativeMp4Engine';
import { resolveRenderOutputSettings } from './mp4DirectorService';
import type { NormalizedStoryboardDoc } from './mp4DirectorService';
import {
  applySoftLimiterAndNormalizeMinus14Lufs,
  coalesceShotBgmMoodSegments,
  measureAudioDbfsLufs,
  TARGET_RMS_MINUS_14_LUFS,
} from './proceduralAudioEngine';
import {
  alignTimelineAudioWithWhisperWasm,
  mapWhisperWordsToShotTokens,
  shouldSkipWhisperWasmOnLowMemory,
} from './whisperAlignerService';
import {
  drawBrowserMotionFrame,
  resolveMultiFormatSafeZoneLayout,
} from './motionThemes';

function makeCanvasSpy(width: number, height: number) {
  let saveDepth = 0;
  let minSaveDepth = 0;
  const textDraws: Array<{ text: string; x: number; y: number; tx: number; ty: number }> = [];
  const boxDraws: Array<{ x: number; y: number; w: number; h: number }> = [];
  let tx = 0;
  let ty = 0;
  const stack: Array<{ tx: number; ty: number; alpha: number; gco: string }> = [];
  const noop = () => {};

  const ctx: any = {
    canvas: { width, height, getContext: () => ctx },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '16px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    filter: 'none',
    imageSmoothingEnabled: true,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: tx, f: ty }),
    setTransform: (a?: number, _b?: number, _c?: number, _d?: number, e?: number, f?: number) => {
      if (typeof a === 'number' && typeof e === 'number' && typeof f === 'number') {
        tx = e;
        ty = f;
      }
    },
    save: () => {
      saveDepth++;
      stack.push({ tx, ty, alpha: ctx.globalAlpha, gco: ctx.globalCompositeOperation });
    },
    restore: () => {
      saveDepth--;
      if (saveDepth < minSaveDepth) minSaveDepth = saveDepth;
      const top = stack.pop();
      if (top) {
        tx = top.tx;
        ty = top.ty;
        ctx.globalAlpha = top.alpha;
        ctx.globalCompositeOperation = top.gco;
      }
    },
    translate: (dx: number, dy: number) => {
      tx += dx;
      ty += dy;
    },
    scale: noop,
    rotate: noop,
    transform: noop,
    clearRect: noop,
    fillRect: (x: number, y: number, w: number, h: number) => boxDraws.push({ x: x + tx, y: y + ty, w, h }),
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    rect: (x: number, y: number, w: number, h: number) => boxDraws.push({ x: x + tx, y: y + ty, w, h }),
    roundRect: (x: number, y: number, w: number, h: number) => boxDraws.push({ x: x + tx, y: y + ty, w, h }),
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    fill: noop,
    stroke: noop,
    clip: noop,
    fillText: (text: string, x: number, y: number) => textDraws.push({ text, x, y, tx, ty }),
    strokeText: noop,
    measureText: (text: string) => ({ width: String(text).length * 9 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    setLineDash: noop,
    drawImage: noop,
  };

  return {
    ctx: ctx as CanvasRenderingContext2D,
    textDraws,
    boxDraws,
    getState: () => ({ saveDepth, minSaveDepth, finalGco: ctx.globalCompositeOperation }),
  };
}

test('Phase 2 Linter: flags duplicate IDs, schema mismatch, missing shots/duration, short/long duration, and TTS language mismatch', () => {
  const brokenBp = {
    schemaVersion: 'legacy-v1',
    format: { aspectRatio: '16:9' },
    shots: [
      {
        id: 's1',
        durationSec: 0.4,
        narration: 'यह एक शानदार कहानी है और आज हम कुछ नया सीखेंगे।',
        characters: [
          { characterId: 'hero_1', name: 'Hero', x: 35, y: 78 },
          { entityId: 'hero_1', name: 'Duplicate Hero', x: 65, y: 78 },
        ],
        props: [
          { entityId: 'lamp_1', type: 'lantern', x: 20, y: 75 },
          { propId: 'lamp_1', type: 'lantern', x: 80, y: 75 },
        ],
      },
      {
        id: 's2',
        narration: 'दूसरा शॉट बहुत लंबा है और इसकी अवधि तीस सेकंड से अधिक है।',
        durationSec: 38,
      },
      {
        id: 's3',
        narration: 'तीसरे शॉट में अवधि का मान गायब है।',
      },
    ],
  };

  const report = validateAndAutoFixBlueprint(JSON.stringify(brokenBp), {
    refreshContract: false,
    stripLegacyBloatHeaders: false,
    linterContext: {
      voiceMode: 'en_US_studio_male',
      brandLanguage: 'english',
    },
  });

  const allDiags = [...report.errors, ...report.warnings];
  const codes = new Set(allDiags.map((d) => d.code));
  assert.ok(codes.has('SCHEMA_VERSION_MISMATCH'), 'expected SCHEMA_VERSION_MISMATCH diagnostic');
  assert.ok(codes.has('SHOT_DURATION_SHORT'), 'expected SHOT_DURATION_SHORT (<1s) diagnostic');
  assert.ok(codes.has('SHOT_DURATION_LONG'), 'expected SHOT_DURATION_LONG (>30s) diagnostic');
  assert.ok(codes.has('MISSING_SHOT_DURATION'), 'expected MISSING_SHOT_DURATION diagnostic');
  assert.ok(codes.has('DUPLICATE_ENTITY_ID'), 'expected DUPLICATE_ENTITY_ID diagnostic');
  assert.ok(codes.has('VOICE_LANGUAGE_MISMATCH'), 'expected VOICE_LANGUAGE_MISMATCH diagnostic');

  // Verify opposite mismatch direction: pure English prose paired with Hindi voice
  const englishWithHindiVoice = validateAndAutoFixBlueprint(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      shots: [
        {
          durationSec: 4,
          narration: 'Welcome to our engineering masterclass on distributed systems and scalability.',
        },
      ],
    }),
    {
      refreshContract: false,
      stripLegacyBloatHeaders: false,
      linterContext: { voiceMode: 'hi_madhur_male', brandLanguage: 'hindi_devanagari' },
    },
  );
  assert.ok(
    englishWithHindiVoice.warnings.some((d) => d.code === 'VOICE_LANGUAGE_MISMATCH'),
    'expected English script + Hindi voice mismatch warning',
  );

  // Verify missing shots[] error
  const noShots = validateAndAutoFixBlueprint(
    JSON.stringify({ schemaVersion: 'omniflow-master-blueprint-v4' }),
    { refreshContract: false },
  );
  assert.ok(noShots.errors.some((d) => d.code === 'MISSING_SHOTS_ARRAY'));
});

test('Phase 2 Memory Guard: Safari/iOS and low-memory devices clamp 1080p/60fps safely and emit advisory', () => {
  const desktopGuard = estimateBrowserExportMemory(20, 1080, 1920, 60, true, undefined, {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/124.0',
    deviceMemory: 16,
  });
  assert.equal(desktopGuard.memoryGuardActive, false);
  assert.equal(desktopGuard.effectiveResolution, '1080p');
  assert.equal(desktopGuard.effectiveFps, 60);

  const iosSafariGuard = estimateBrowserExportMemory(45, 1080, 1920, 60, true, undefined, {
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    hardwareConcurrency: 4,
    devicePixelRatio: 3,
    screenWidth: 390,
    screenHeight: 844,
  });
  assert.equal(iosSafariGuard.memoryGuardActive, true);
  assert.equal(iosSafariGuard.effectiveResolution, '720p');
  assert.equal(iosSafariGuard.effectiveFps, 30);
  assert.ok(iosSafariGuard.advisory.length > 10);
});

test('Phase 2 Audio Mastering: -14 LUFS loudness normalization & soft peak limiter prevents clipping across quiet and overdriven signals', () => {
  const sampleRate = 48000;
  const len = sampleRate * 2;

  // 1) Moderate-quiet stereo narration + BGM (RMS ~ 0.088 -> ~ -21.1 LUFS) boosted cleanly to -14 LUFS
  const quietL = new Float32Array(len);
  const quietR = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const s = 0.125 * Math.sin((2 * Math.PI * 220 * i) / sampleRate);
    quietL[i] = s;
    quietR[i] = s * 0.96;
  }
  const quietMaster = applySoftLimiterAndNormalizeMinus14Lufs([quietL, quietR]);
  assert.ok(quietMaster.peakAfter <= 0.965, `Peak exceeded soft ceiling: ${quietMaster.peakAfter}`);
  assert.ok(
    Math.abs(quietMaster.lufsAfter - -14.0) <= 0.75,
    `Expected ~ -14 LUFS, got ${quietMaster.lufsAfter.toFixed(2)}`,
  );
  assert.ok(Math.abs(measureAudioDbfsLufs(quietL) - -14.0) <= 0.75);

  // 2) Hot overdriven signal (peak ~ 1.85) -> clamped smoothly <= 0.96
  const hotL = new Float32Array(len);
  const hotR = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const env = i % 2400 < 240 ? 1.85 : 0.45;
    hotL[i] = env * Math.sin((2 * Math.PI * 330 * i) / sampleRate);
    hotR[i] = env * Math.cos((2 * Math.PI * 330 * i) / sampleRate);
  }
  const hotMaster = applySoftLimiterAndNormalizeMinus14Lufs(
    [hotL, hotR],
    TARGET_RMS_MINUS_14_LUFS,
    0.96,
  );
  assert.ok(hotMaster.peakAfter <= 0.961, `Soft limiter failed: ${hotMaster.peakAfter}`);
  assert.ok(hotMaster.peakBefore > 1.0);

  // 3) Smooth audioMood crossfade segment coalescing
  const moods = coalesceShotBgmMoodSegments(
    [
      { startSec: 0, endSec: 4, audioMood: 'mystery_suspense' },
      { startSec: 4, endSec: 8, audioMood: 'mystery_suspense' },
      { startSec: 8, endSec: 13, audioMood: 'cinematic_rise' },
    ],
    13,
    'cinematic_rise',
  );
  assert.equal(moods.length, 2);
  assert.equal(moods[0].mood, 'mystery_suspense');
  assert.equal(moods[0].endSec - moods[0].startSec, 8);
  assert.equal(moods[1].mood, 'cinematic_rise');
  assert.equal(moods[1].endSec - moods[1].startSec, 5);
});

test('Phase 2 Whisper WASM Captions: adapter alignment syncs word timings accurately and falls back cleanly when unavailable or low-memory', async () => {
  const sampleRate = 16000;
  const mockAudioBuffer = {
    sampleRate,
    numberOfChannels: 1,
    length: sampleRate * 4,
    duration: 4.0,
    getChannelData: () => new Float32Array(sampleRate * 4).fill(0.08),
  } as unknown as AudioBuffer;

  const shotTimeline = [
    {
      index: 0,
      startSec: 0,
      endSec: 4.0,
      captionText: 'Build faster videos today',
      narrationText: 'Build faster videos today',
    },
  ];

  // 1) Active Whisper WASM adapter path
  const alignedRes = await alignTimelineAudioWithWhisperWasm({
    audioBuffer: mockAudioBuffer,
    shots: shotTimeline,
    memoryEnv: { userAgent: 'Chrome Desktop', deviceMemory: 8 },
    adapter: async () => [
      { word: 'Build', startSec: 0.2, endSec: 0.6 },
      { word: 'faster', startSec: 0.8, endSec: 1.5 },
      { word: 'videos', startSec: 1.8, endSec: 2.6 },
      { word: 'today', startSec: 2.9, endSec: 3.6 },
    ],
  });
  assert.equal(alignedRes.engineUsed, 'whisper_wasm');
  assert.equal(alignedRes.detectedWordsCount, 4);
  const wordsShot0 = alignedRes.shotWords.get(0);
  assert.ok(wordsShot0 && wordsShot0.length === 4);
  assert.ok(Math.abs(wordsShot0[1].startNorm - 0.2) < 0.02, 'expected second word at 0.8s / 4.0s = 0.2');
  assert.ok(Math.abs(wordsShot0[3].endNorm - 0.9) < 0.02, 'expected final word end at 3.6s / 4.0s = 0.9');

  // Feed Whisper map into compileTimedStoryboard and verify compiled scene words use aligned timings
  const storyboard: NormalizedStoryboardDoc = {
    title: 'Whisper Test',
    caption: 'Build faster videos today',
    visual: 'Studio desk',
    language: 'english',
    preset: 'educational',
    tone: 'engaging',
    narration: 'Build faster videos today',
    elevenlabs_script: 'Build faster videos today',
    brand: {
      name: 'OmniFlow Studio',
      logoUrl: '',
      cta: 'omniflow.studio',
    },
    houses: [],
    slices: [],
    format: { aspectRatio: '16:9' },
    scenes: [
      {
        scene_type: 'cosmic_hook',
        camera_move: 'zoom_in',
        duration_sec: 4,
        durationSec: 4,
        narration: 'Build faster videos today',
        elevenlabs_script: 'Build faster videos today',
        caption: 'Build faster videos today',
        kicker: 'DEMO',
        title: 'Whisper Test',
        visual: 'Studio desk',
        houses: [],
        accent_keyword: 'guru',
        slices: [],
      },
    ],
  };
  const compiled = compileTimedStoryboard(
    storyboard,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    false,
    alignedRes.shotWords,
  );
  assert.ok(Math.abs(compiled.scenes[0].words[1].startNorm - 0.2) < 0.02);

  // 2) Graceful fallback when adapter throws
  const errorFallback = await alignTimelineAudioWithWhisperWasm({
    audioBuffer: mockAudioBuffer,
    shots: shotTimeline,
    memoryEnv: { userAgent: 'Chrome Desktop', deviceMemory: 8 },
    adapter: async () => {
      throw new Error('WASM model network blocked');
    },
  });
  assert.equal(errorFallback.engineUsed, 'phonetic_fallback');
  assert.equal(errorFallback.fallbackReason, 'whisper_runtime_error');
  assert.equal(errorFallback.shotWords.size, 0);

  // 3) Mobile low-memory skip guard
  assert.equal(shouldSkipWhisperWasmOnLowMemory({ deviceMemory: 2, userAgent: 'Android' }).skip, true);
  assert.equal(shouldSkipWhisperWasmOnLowMemory({ deviceMemory: 8, userAgent: 'Chrome Desktop' }).skip, false);

  // 4) Punctuation / unmatched word monotonic interpolation test
  const mappedMixed = mapWhisperWordsToShotTokens({
    captionText: 'Namaste — friends',
    whisperWords: [
      { word: 'Namaste', startSec: 0.4, endSec: 1.0 },
      { word: 'friends', startSec: 2.0, endSec: 3.2 },
    ],
    shotStartSec: 0,
    shotEndSec: 4.0,
  });
  assert.ok(mappedMixed && mappedMixed.length === 3);
  assert.ok(mappedMixed[1].startNorm >= mappedMixed[0].endNorm);
  assert.ok(mappedMixed[2].startNorm > 0.45);
});

test('Phase 2 Multi-Format Export: 9:16, 16:9, 1:1, and 4:5 preserve distinct canvas dimensions, safe zones, and full render bounds', () => {
  const formats = [
    { ratio: '9:16' as const, w: 1080, h: 1920 },
    { ratio: '16:9' as const, w: 1920, h: 1080 },
    { ratio: '1:1' as const, w: 1080, h: 1080 },
    { ratio: '4:5' as const, w: 1080, h: 1350 },
  ];

  // 1) Distinct dimensions & output settings per format
  const layouts = formats.map((f) => {
    const dim = resolveBrowserExportDimensions(f.ratio, '1080p', 60);
    const out = resolveRenderOutputSettings(f.ratio, '1080p');
    assert.equal(dim.width, f.w);
    assert.equal(dim.height, f.h);
    assert.equal(out.width, f.w);
    assert.equal(out.height, f.h);
    return resolveMultiFormatSafeZoneLayout(dim.width, dim.height);
  });

  // Ensure each layout computes distinct calibrated parameters
  assert.equal(layouts[0].format, '9:16');
  assert.equal(layouts[1].format, '16:9');
  assert.equal(layouts[2].format, '1:1');
  assert.equal(layouts[3].format, '4:5');
  assert.ok(layouts[3].captionSafeBoxHeightRatio > layouts[0].captionSafeBoxHeightRatio);
  assert.ok(layouts[1].maxWordsPerPhraseRich > layouts[0].maxWordsPerPhraseRich);

  // 2) Full frame render test at 9:16, 16:9, 1:1, and 4:5 verifying clean canvas state and in-bounds captions/pills
  const docBase: NormalizedStoryboardDoc = {
    title: 'Multi Format Test',
    caption: 'Every aspect ratio frames captions and subjects cleanly inside safe bounds.',
    visual: 'Modern creator workspace',
    language: 'english',
    preset: 'educational',
    tone: 'engaging',
    narration: 'Every aspect ratio frames captions and subjects cleanly inside safe bounds.',
    elevenlabs_script: 'Every aspect ratio frames captions and subjects cleanly inside safe bounds.',
    brand: {
      name: 'OmniFlow Studio',
      logoUrl: '',
      cta: 'omniflow.studio',
    },
    houses: [],
    slices: [],
    format: { aspectRatio: '16:9' },
    scenes: [
      {
        scene_type: 'cosmic_hook',
        camera_move: 'zoom_in',
        duration_sec: 5,
        durationSec: 5,
        narration: 'Every aspect ratio frames captions and subjects cleanly inside safe bounds.',
        elevenlabs_script: 'Every aspect ratio frames captions and subjects cleanly inside safe bounds.',
        caption: 'Every aspect ratio frames captions and subjects cleanly inside safe bounds.',
        kicker: 'FORMAT CHECK',
        title: 'Multi Format Test',
        visual: 'Modern creator workspace',
        houses: [],
        accent_keyword: 'guru',
        slices: [],
        customAnim: {
          blueprintShot: {
            durationSec: 5,
            narration: 'Every aspect ratio frames captions and subjects cleanly inside safe bounds.',
            sceneType: 'cartoon_story',
            title: 'Multi-Format Framing',
            badge: 'FORMAT TEST',
            background: 'office',
            camera: 'static',
            characters: [{ characterId: 'host', name: 'Host', style: 'cartoon', x: 50, y: 80 }],
          },
        },
      },
    ],
  };

  const brand = {
    brandName: 'OmniFlow Studio',
    logoUrl: '',
    websiteCta: 'omniflow.studio',
    visualPreset: 'educational' as const,
    language: 'english' as const,
    tone: 'engaging' as const,
    customTone: '',
    placementMode: 'always_on' as const,
  };

  for (const f of formats) {
    const compiled = compileTimedStoryboard({ ...docBase, format: { aspectRatio: f.ratio } });
    const spy = makeCanvasSpy(f.w, f.h);
    drawBrowserMotionFrame({
      ctx: spy.ctx,
      width: f.w,
      height: f.h,
      timeSec: 1.5,
      totalDurationSec: compiled.totalDurationSec,
      scenes: compiled.scenes,
      theme: 'paper-atlas',
      brand,
      logoImage: null,
      globalBgImage: null,
      rich2dSceneEngineEnabled: true,
    });
    const st = spy.getState();
    assert.equal(st.saveDepth, 0, `Unbalanced save/restore for ${f.ratio}`);
    assert.ok(st.minSaveDepth >= 0, `Extra restore for ${f.ratio}`);
    assert.equal(st.finalGco, 'source-over', `Composite mode leaked for ${f.ratio}`);
    assert.ok(spy.textDraws.length > 0, `Expected caption/HUD text draws for ${f.ratio}`);
    for (const td of spy.textDraws) {
      const absX = td.x + td.tx;
      const absY = td.y + td.ty;
      assert.ok(absX >= -20 && absX <= f.w + 20, `Out-of-bounds text X (${absX}) for ${f.ratio} (${f.w})`);
      assert.ok(absY >= -20 && absY <= f.h + 20, `Out-of-bounds text Y (${absY}) for ${f.ratio} (${f.h})`);
    }
  }
});
