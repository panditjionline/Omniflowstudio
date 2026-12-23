import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildJsonReelClipsFromRawJson,
  parseOmniFlowJsonToSceneClips,
  renderJsonSceneBridgeFrame,
} from './jsonSceneBridge';
import { buildTimelineSegments, generateSmartEdlClips } from './reelEngine';
import { ReelMediaClip } from './types';

test('parseOmniFlowJsonToSceneClips parses real omniflow-master-blueprint-v4 JSON cleanly', () => {
  const samplePath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/pitru-dosh-faceless-blueprint_55fddd91.json',
  );
  const rawJson = fs.readFileSync(samplePath, 'utf8');

  const parsed = parseOmniFlowJsonToSceneClips(rawJson, 'Pitru Dosh Blueprint');
  assert.equal(parsed.ok, true);
  assert.ok(parsed.scenes.length >= 6);
  assert.ok(parsed.blueprintTitle.length > 0);

  const first = parsed.scenes[0];
  assert.equal(first.sceneIndex, 0);
  assert.equal(first.totalScenesInSource, parsed.scenes.length);
  assert.ok(first.defaultDurationSec >= 1.5);
  assert.ok(first.captionText.includes('पितृ') || first.narrationText.includes('पितृ'));
  assert.ok(first.primaryBg.startsWith('#'));

  const built = buildJsonReelClipsFromRawJson(rawJson, {
    sourceLabel: 'Pitru Dosh Blueprint',
    defaultFramingMode: 'cover',
    defaultTransition: 'crossfade',
  });
  assert.equal(built.ok, true);
  assert.equal(built.clips.length, parsed.scenes.length);
  assert.equal(built.clips[0].kind, 'json_scene');
  assert.equal(built.clips[0].motionPreset, 'none');
  assert.ok(built.clips[0].jsonScene);
});

test('parseOmniFlowJsonToSceneClips supports MP4 Studio Storyboard scenes[] format and synthetic fallback', () => {
  const storyboardJson = JSON.stringify({
    title: 'Quick Storyboard Reel',
    language: 'hi',
    scenes: [
      {
        title: 'Opening Hook',
        narration: 'Namaste dosto, aaj dekhenge smart editing.',
        durationSec: 3.5,
        bgTop: '#0F172A',
        bgBottom: '#1E293B',
      },
      {
        title: 'Custom Shot Scene',
        durationSec: 4.5,
        customAnim: {
          bgTop: '#1A0B2E',
          bgBottom: '#311042',
          accent: '#34D399',
          blueprintShot: {
            shotId: 'custom_1',
            title: 'Hero Card',
            narration: 'Yeh scene blueprintShot se render hota hai.',
            captionText: 'Hero Card',
            durationSec: 4.5,
            sceneType: 'custom',
            background: 'blank_canvas',
            backgroundShapes: [],
            characters: [],
            props: [],
            cameraKeyframes: [{ t: 0, x: 50, y: 50, zoom: 1 }],
          },
        },
      },
    ],
  });

  const parsed = parseOmniFlowJsonToSceneClips(storyboardJson, 'Storyboard Test');
  assert.equal(parsed.ok, true);
  assert.equal(parsed.blueprintTitle, 'Quick Storyboard Reel');
  assert.equal(parsed.scenes.length, 2);
  assert.equal(parsed.scenes[0].defaultDurationSec, 3.5);
  assert.equal(parsed.scenes[0].primaryBg, '#0F172A');
  assert.equal(parsed.scenes[1].shot.shotId, 'custom_1');
  assert.equal(parsed.scenes[1].defaultDurationSec, 4.5);
});

test('parseOmniFlowJsonToSceneClips rejects invalid JSON or unrecognized objects safely', () => {
  const emptyRes = parseOmniFlowJsonToSceneClips('   ');
  assert.equal(emptyRes.ok, false);
  assert.ok(emptyRes.error);

  const syntaxErr = parseOmniFlowJsonToSceneClips('{bad json');
  assert.equal(syntaxErr.ok, false);
  assert.ok(syntaxErr.error?.toLowerCase().includes('invalid json'));

  const unknownSchema = parseOmniFlowJsonToSceneClips(JSON.stringify({ hello: 'world' }));
  assert.equal(unknownSchema.ok, false);
  assert.ok(unknownSchema.error?.includes('shots[]'));
});

test('hybrid timeline preserves json_scene clips alongside photo/intro/outro cards in Smart EDL', () => {
  const sampleJson = JSON.stringify({
    presetName: 'Mini Scene Pack',
    shots: [
      {
        shotId: 's1',
        title: 'Animated Intro',
        narration: 'Scene one',
        durationSec: 4.2,
        sceneType: 'custom',
        background: 'blank_canvas',
        backgroundShapes: [],
        characters: [],
        props: [],
      },
    ],
  });

  const jsonBuilt = buildJsonReelClipsFromRawJson(sampleJson, {
    defaultFramingMode: 'cover',
    defaultTransition: 'slide_left',
  });
  const photoClip: ReelMediaClip = {
    id: 'photo_1',
    name: 'product.jpg',
    kind: 'image',
    mimeType: 'image/jpeg',
    objectUrl: 'blob:photo',
    nativeDurationSec: null,
    durationSec: 3,
    framingMode: 'cover',
    motionPreset: 'slow_zoom_in',
    transitionToNext: 'crossfade',
    caption: '',
  };

  const hybridEdl = generateSmartEdlClips([photoClip, ...jsonBuilt.clips], {
    directorPreset: 'balanced_story',
    voiceoverDurationSec: null,
    hasLogo: false,
    includeIntroCard: true,
    introTitleText: 'Hybrid Reel',
    includeOutroCard: true,
    outroCtaText: 'Follow Now',
    defaultFramingMode: 'cover',
    defaultTransition: 'crossfade',
  });

  assert.equal(hybridEdl.length, 4);
  assert.equal(hybridEdl[0].kind, 'intro_card');
  assert.equal(hybridEdl[1].kind, 'image');
  assert.equal(hybridEdl[2].kind, 'json_scene');
  assert.equal(hybridEdl[2].durationSec, 4.2);
  assert.equal(hybridEdl[2].motionPreset, 'none');
  assert.equal(hybridEdl[3].kind, 'outro_card');

  const { segments, totalDurationSec } = buildTimelineSegments(hybridEdl);
  assert.equal(segments.length, 4);
  assert.ok(totalDurationSec > 10);
});

test('renderJsonSceneBridgeFrame safely renders and falls back cleanly on headless canvas stub', () => {
  const sampleJson = JSON.stringify({
    presetName: 'Canvas Bridge Test',
    shots: [
      {
        shotId: 's_canvas',
        title: 'Title Scene',
        narration: 'Hello',
        durationSec: 3,
        sceneType: 'custom',
        background: 'blank_canvas',
        backgroundShapes: [],
        characters: [],
        props: [],
      },
    ],
  });
  const built = buildJsonReelClipsFromRawJson(sampleJson, {
    defaultFramingMode: 'cover',
    defaultTransition: 'crossfade',
  });
  const jsonClip = built.clips[0];

  const ops: string[] = [];
  const fakeGrad = { addColorStop: () => {} };
  const fakeCtx = {
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    beginPath: () => ops.push('beginPath'),
    rect: () => ops.push('rect'),
    clip: () => ops.push('clip'),
    translate: () => {},
    scale: () => {},
    createLinearGradient: () => fakeGrad,
    fillRect: () => ops.push('fillRect'),
    fillText: () => ops.push('fillText'),
    globalAlpha: 1,
    filter: 'none',
    fillStyle: '#000',
    textAlign: 'center',
    textBaseline: 'middle',
    font: '16px sans-serif',
  } as unknown as CanvasRenderingContext2D;

  renderJsonSceneBridgeFrame({
    ctx: fakeCtx,
    width: 720,
    height: 1280,
    clip: jsonClip,
    localTimeSec: 1.0,
    progress: 0.33,
    globalTimeSec: 1.0,
    alpha: 0.9,
    slideXNorm: 0,
    slideYNorm: 0,
    transitionScale: 1,
    cssFilter: 'none',
    hideInternalCaption: true,
  });

  assert.equal(ops[0], 'save');
  assert.ok(ops.includes('clip'));
  assert.ok(ops.includes('fillRect'));
  assert.equal(ops[ops.length - 1], 'restore');
});
