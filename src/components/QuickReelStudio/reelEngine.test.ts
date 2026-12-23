import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCaptionVisualPreset,
  buildTimelineSegments,
  computeAudioMixSchedule,
  computeBgmGainEnvelopeAt,
  computeClipAudioSegmentsSchedule,
  computeClipTransform,
  computeCornerWatermarkAlphaMultiplier,
  computeTimelineStripLayout,
  DEFAULT_AUDIO_MIX_CONFIG,
  detectBestRecorderMimeType,
  easeInOutCubic,
  generateAutoEdlClips,
  generateSmartEdlClips,
  getCanvasDimensions,
  getVisualFilterCss,
  matchClipsDurationToTarget,
  parseSrtOrLines,
  resolveActiveCaptionState,
  resolveActiveCaptionText,
  resolveActiveClipStatesAtTime,
  serializeCuesToSrt,
  shiftCaptionCueTiming,
} from './reelEngine';
import { CaptionStyleConfig, ReelMediaClip } from './types';

function makeDummyClips(count: number): ReelMediaClip[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `clip-${idx + 1}`,
    name: `photo-${idx + 1}.jpg`,
    kind: 'image' as const,
    mimeType: 'image/jpeg',
    objectUrl: `blob:dummy-${idx + 1}`,
    nativeDurationSec: null,
    durationSec: 3,
    framingMode: 'cover',
    motionPreset: 'slow_zoom_in',
    transitionToNext: 'crossfade',
    caption: '',
  }));
}

test('getCanvasDimensions returns crisp 720p defaults and 1080p high-res presets', () => {
  assert.deepEqual(getCanvasDimensions('9:16', '720p'), { width: 720, height: 1280 });
  assert.deepEqual(getCanvasDimensions('9:16', '1080p'), { width: 1080, height: 1920 });
  assert.deepEqual(getCanvasDimensions('16:9', '720p'), { width: 1280, height: 720 });
  assert.deepEqual(getCanvasDimensions('16:9', '1080p'), { width: 1920, height: 1080 });
  assert.deepEqual(getCanvasDimensions('1:1', '720p'), { width: 720, height: 720 });
  assert.deepEqual(getCanvasDimensions('1:1', '1080p'), { width: 1080, height: 1080 });
});

test('easeInOutCubic produces smooth S-curve endpoints and midpoint', () => {
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeInOutCubic(1), 1);
  assert.ok(easeInOutCubic(0.25) < 0.25);
  assert.ok(easeInOutCubic(0.75) > 0.75);
});

test('generateAutoEdlClips defaults to 3s per clip without voiceover and alternates motion presets', () => {
  const clips = generateAutoEdlClips(makeDummyClips(5), null);
  assert.equal(clips.length, 5);
  for (const clip of clips) {
    assert.equal(clip.durationSec, 3);
  }
  assert.deepEqual(
    clips.map((c) => c.motionPreset),
    ['slow_zoom_in', 'slow_zoom_out', 'gentle_pan_left', 'gentle_pan_right', 'slow_zoom_in'],
  );
});

test('generateSmartEdlClips supports Balanced Story, Fast Reel, Calm Info, plus framing & default transition overrides', () => {
  const edl = generateSmartEdlClips(makeDummyClips(3), {
    directorPreset: 'balanced_story',
    voiceoverDurationSec: 17,
    hasLogo: true,
    includeIntroCard: true,
    introTitleText: 'My Brand Story',
    includeOutroCard: true,
    outroCtaText: 'Follow Us',
    defaultFramingMode: 'fit_blur',
    defaultTransition: 'slide_up',
  });

  assert.equal(edl.length, 5);
  assert.equal(edl[0].kind, 'intro_card');
  assert.equal(edl[1].framingMode, 'fit_blur');
  assert.equal(edl[1].transitionToNext, 'slide_up');
  assert.equal(edl[4].kind, 'outro_card');
  const total = edl.reduce((acc, c) => acc + c.durationSec, 0);
  assert.ok(Math.abs(total - 17) < 0.1);
});

test('resolveActiveClipStatesAtTime handles crossfade, slide_left, slide_up, zoom_fade, and hard cut', () => {
  const clips = generateAutoEdlClips(makeDummyClips(2), 8); // 4s each

  const crossfadeSegs = buildTimelineSegments(clips).segments;
  const crossfadeMid = resolveActiveClipStatesAtTime(crossfadeSegs, 4.25);
  assert.equal(crossfadeMid.length, 2);
  assert.equal(crossfadeMid[0].alpha, 0.5);
  assert.equal(crossfadeMid[1].alpha, 0.5);

  clips[0].transitionToNext = 'slide_left';
  const slideLeftMid = resolveActiveClipStatesAtTime(buildTimelineSegments(clips).segments, 4.25);
  assert.equal(slideLeftMid[0].slideXNorm, -0.5);
  assert.equal(slideLeftMid[1].slideXNorm, 0.5);

  clips[0].transitionToNext = 'slide_up';
  const slideUpMid = resolveActiveClipStatesAtTime(buildTimelineSegments(clips).segments, 4.25);
  assert.equal(slideUpMid[0].slideYNorm, -0.5);
  assert.equal(slideUpMid[1].slideYNorm, 0.5);

  clips[0].transitionToNext = 'zoom_fade';
  const zoomFadeMid = resolveActiveClipStatesAtTime(buildTimelineSegments(clips).segments, 4.25);
  assert.equal(zoomFadeMid[0].alpha, 0.5);
  assert.equal(zoomFadeMid[1].alpha, 0.5);
  assert.ok(zoomFadeMid[0].transitionScale > 1);
  assert.ok(zoomFadeMid[1].transitionScale > 1);

  clips[0].transitionToNext = 'none';
  const cutMid = resolveActiveClipStatesAtTime(buildTimelineSegments(clips).segments, 4.1);
  assert.equal(cutMid.length, 1);
  assert.equal(cutMid[0].segment.clip.id, 'clip-2');
});

test('getVisualFilterCss returns valid CSS filter strings for all Phase 3 visual styles', () => {
  assert.equal(getVisualFilterCss('normal'), 'none');
  assert.ok(getVisualFilterCss('warm_cinematic').includes('sepia'));
  assert.ok(getVisualFilterCss('crisp_contrast').includes('contrast'));
  assert.ok(getVisualFilterCss('subtle_vintage').includes('sepia'));
  assert.ok(getVisualFilterCss('bw_classic').includes('grayscale(1)'));
});

test('computeTimelineStripLayout produces proportional block widths and accurate playhead position', () => {
  const clips = makeDummyClips(2);
  clips[0].durationSec = 2;
  clips[1].durationSec = 6;
  const { segments, totalDurationSec } = buildTimelineSegments(clips);
  const layout = computeTimelineStripLayout(segments, totalDurationSec, 5);
  assert.equal(layout.blocks.length, 2);
  assert.ok(layout.blocks[1].widthPx > layout.blocks[0].widthPx);
  assert.ok(layout.playheadPx > layout.blocks[1].leftPx && layout.playheadPx < layout.totalWidthPx);
});

test('computeClipTransform supports none and overscanned pan/zoom presets', () => {
  assert.deepEqual(computeClipTransform('none', 0.5), {
    scale: 1,
    offsetXNorm: 0,
    offsetYNorm: 0,
  });

  const panLeftStart = computeClipTransform('gentle_pan_left', 0);
  const panLeftEnd = computeClipTransform('gentle_pan_left', 1);
  assert.ok(panLeftStart.scale >= 1.1);
  assert.ok(panLeftStart.offsetXNorm > 0 && panLeftEnd.offsetXNorm < 0);
});

test('parseSrtOrLines parses SRT timestamps, distributes plain lines, and respects voiceover start delay', () => {
  const srtInput = `1
00:00:00,500 --> 00:00:02,500
First subtitle line

2
00:00:03,000 --> 00:00:05,250
Second subtitle line`;
  const srtResult = parseSrtOrLines(srtInput, 10);
  assert.equal(srtResult.modeDetected, 'srt');
  assert.equal(srtResult.cues.length, 2);
  assert.equal(srtResult.cues[0].startSec, 0.5);
  assert.equal(srtResult.cues[0].endSec, 2.5);

  const plainInput = `Opening hook line\nMiddle insight line\nClosing CTA line`;
  const plainDelayed = parseSrtOrLines(plainInput, 16, {
    voiceoverDurationSec: 12,
    voiceoverStartDelaySec: 1.5,
  });
  assert.equal(plainDelayed.modeDetected, 'lines');
  assert.equal(plainDelayed.cues.length, 3);
  assert.equal(plainDelayed.cues[0].startSec, 1.5);
  assert.equal(plainDelayed.cues[2].endSec, 13.5);
});

test('serializeCuesToSrt and shiftCaptionCueTiming preserve inline text fixes and +/-0.5s timing edits', () => {
  const parsed = parseSrtOrLines('Line one\nLine two', 6);
  const shifted = shiftCaptionCueTiming(parsed.cues, 0, {
    text: 'Line one fixed',
    startDeltaSec: 0.5,
    endDeltaSec: 0.5,
  });
  assert.equal(shifted[0].text, 'Line one fixed');
  assert.equal(shifted[0].startSec, 0.5);
  assert.equal(shifted[0].endSec, 3.5);

  const srt = serializeCuesToSrt(shifted);
  const reparsed = parseSrtOrLines(srt, 6);
  assert.equal(reparsed.modeDetected, 'srt');
  assert.equal(reparsed.cues[0].text, 'Line one fixed');
  assert.equal(reparsed.cues[0].startSec, 0.5);
  assert.equal(reparsed.cues[0].endSec, 3.5);
});

test('resolveActiveCaptionState tracks proportional Karaoke word highlight progression and caption presets', () => {
  const clips = makeDummyClips(2);
  clips[0].caption = 'One Two Three Four';
  const { segments } = buildTimelineSegments(clips);
  const cues = [
    { id: 'c1', startSec: 0, endSec: 4, text: 'Fallback' },
    { id: 'c2', startSec: 3, endSec: 6, text: 'SRT Line 2' },
  ];
  assert.equal(resolveActiveCaptionText(1.0, segments, cues), 'One Two Three Four');
  const startState = resolveActiveCaptionState(0.2, segments, cues);
  const lateState = resolveActiveCaptionState(2.8, segments, cues);
  assert.equal(startState?.activeWordIndex, 0);
  assert.equal(lateState?.activeWordIndex, 3);

  const baseStyle: CaptionStyleConfig = {
    fontSizePx: 30,
    textColor: '#ffffff',
    highlightPill: true,
    verticalPosition: 'bottom',
    animationStyle: 'karaoke',
    visualPreset: 'clean_dark_pill',
  };
  const hookStyle = applyCaptionVisualPreset('bold_yellow_hook', baseStyle);
  assert.equal(hookStyle.highlightPill, false);
  assert.equal(hookStyle.visualPreset, 'bold_yellow_hook');
});

test('computeAudioMixSchedule and computeBgmGainEnvelopeAt handle fade-in, auto-ducking, voiceover delay, and scrub offset', () => {
  const mix = {
    ...DEFAULT_AUDIO_MIX_CONFIG,
    voiceoverStartDelaySec: 2.0,
    bgmTrimStartSec: 15.0,
    bgmFadeInEnabled: true,
    bgmFadeOutEnabled: true,
    bgmDuckingEnabled: true,
  };

  // Fade-in at 0.0 -> 0, full at 1.0 before VO starts (2.0), ducked ~50% inside VO [2.0..10.0], restored around 11.0, faded at 15.0
  assert.equal(computeBgmGainEnvelopeAt(0, 15, 2, 10, 0.8, mix), 0);
  assert.equal(computeBgmGainEnvelopeAt(1.0, 15, 2, 10, 0.8, mix), 0.8);
  assert.equal(computeBgmGainEnvelopeAt(5.0, 15, 2, 10, 0.8, mix), 0.4);
  assert.equal(computeBgmGainEnvelopeAt(11.0, 15, 2, 10, 0.8, mix), 0.8);
  assert.equal(computeBgmGainEnvelopeAt(15.0, 15, 2, 10, 0.8, mix), 0);

  // Playback starting at t = 0: VO delayed 2s, BGM trimmed to 15s mod 40s = 15s
  const startPlan = computeAudioMixSchedule({
    offsetSec: 0,
    totalDurationSec: 15,
    voiceoverDurationSec: 8,
    bgmDurationSec: 40,
    voiceoverVolume: 100,
    bgmVolume: 80,
    audioMix: mix,
  });
  assert.equal(startPlan.voiceover.shouldPlay, true);
  assert.equal(startPlan.voiceover.delayFromNowSec, 2);
  assert.equal(startPlan.voiceover.bufferOffsetSec, 0);
  assert.equal(startPlan.bgm.loopOffsetSec, 15);
  assert.ok(startPlan.bgm.gainKeyframes.some((k) => k.gain === 0.4));

  // Scrubbing mid-voiceover to t = 5.0s: VO starts immediately at bufferOffset=3.0s, BGM seeks to (15+5)=20s
  const scrubPlan = computeAudioMixSchedule({
    offsetSec: 5,
    totalDurationSec: 15,
    voiceoverDurationSec: 8,
    bgmDurationSec: 40,
    voiceoverVolume: 100,
    bgmVolume: 80,
    audioMix: mix,
  });
  assert.equal(scrubPlan.voiceover.delayFromNowSec, 0);
  assert.equal(scrubPlan.voiceover.bufferOffsetSec, 3);
  assert.equal(scrubPlan.voiceover.playDurationSec, 5);
  assert.equal(scrubPlan.bgm.loopOffsetSec, 20);
});

test('matchClipsDurationToTarget scales clips accurately to target voiceover + delay duration', () => {
  const clips = makeDummyClips(3); // 9s total
  const matched = matchClipsDurationToTarget(clips, 18.5);
  const sum = matched.reduce((acc, c) => acc + c.durationSec, 0);
  assert.ok(Math.abs(sum - 18.5) <= 0.11);
});

test('detectBestRecorderMimeType prefers MP4 if supported and gracefully falls back to WebM', () => {
  const mp4Browser = detectBestRecorderMimeType((mime) => mime.startsWith('video/mp4'));
  assert.equal(mp4Browser.extension, 'mp4');
  assert.ok(mp4Browser.mimeType.includes('mp4'));

  const webmOnlyBrowser = detectBestRecorderMimeType((mime) => mime === 'video/webm;codecs=vp8,opus');
  assert.equal(webmOnlyBrowser.extension, 'webm');
  assert.equal(webmOnlyBrowser.mimeType, 'video/webm;codecs=vp8,opus');
});

test('computeClipAudioSegmentsSchedule schedules video clip audio windows with scrub offsets and duration clamping', () => {
  const clips = makeDummyClips(2);
  clips[0].kind = 'video';
  clips[0].durationSec = 4;
  clips[1].kind = 'video';
  clips[1].durationSec = 5;
  const { segments } = buildTimelineSegments(clips);
  const durations = new Map<string, number>([
    ['clip-1', 2.5],
    ['clip-2', 8],
  ]);

  const fromStart = computeClipAudioSegmentsSchedule({
    segments,
    offsetSec: 0,
    totalDurationSec: 9,
    clipAudioDurations: durations,
  });
  assert.equal(fromStart.length, 2);
  assert.deepEqual(fromStart[0], {
    clipId: 'clip-1',
    objectUrl: 'blob:dummy-1',
    delayFromNowSec: 0,
    bufferOffsetSec: 0,
    playDurationSec: 4,
  });
  assert.deepEqual(fromStart[1], {
    clipId: 'clip-2',
    objectUrl: 'blob:dummy-2',
    delayFromNowSec: 4,
    bufferOffsetSec: 0,
    playDurationSec: 5,
  });

  // Scrubbing to t = 3.0s inside clip-1 (which loops modulo 2.5s -> bufferOffset 0.5s)
  const scrubbed = computeClipAudioSegmentsSchedule({
    segments,
    offsetSec: 3,
    totalDurationSec: 9,
    clipAudioDurations: durations,
  });
  assert.equal(scrubbed.length, 2);
  assert.equal(scrubbed[0].delayFromNowSec, 0);
  assert.equal(scrubbed[0].bufferOffsetSec, 0.5);
  assert.equal(scrubbed[0].playDurationSec, 1);
  assert.equal(scrubbed[1].delayFromNowSec, 1);
});

test('computeCornerWatermarkAlphaMultiplier hides corner watermark during intro_card and restores it on normal/outro clips', () => {
  const clips = makeDummyClips(3);
  clips[0].kind = 'intro_card';
  clips[0].durationSec = 2;
  clips[1].kind = 'image';
  clips[1].durationSec = 3;
  clips[2].kind = 'outro_card';
  clips[2].durationSec = 2;
  const { segments } = buildTimelineSegments(clips);

  const onIntro = resolveActiveClipStatesAtTime(segments, 0.5);
  assert.equal(computeCornerWatermarkAlphaMultiplier(onIntro), 0);

  // Mid-crossfade from intro_card (alpha 0.5) -> image (alpha 0.5)
  const onTransition = resolveActiveClipStatesAtTime(segments, 2.25);
  assert.equal(computeCornerWatermarkAlphaMultiplier(onTransition), 0.5);

  const onImage = resolveActiveClipStatesAtTime(segments, 3.5);
  assert.equal(computeCornerWatermarkAlphaMultiplier(onImage), 1);

  const onOutro = resolveActiveClipStatesAtTime(segments, 6.2);
  assert.equal(computeCornerWatermarkAlphaMultiplier(onOutro), 1);
});

