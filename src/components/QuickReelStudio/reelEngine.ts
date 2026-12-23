import { renderJsonSceneBridgeFrame } from './jsonSceneBridge';
import {
  AudioMixConfig,
  CaptionAnimationStyle,
  CaptionStyleConfig,
  CaptionVisualPreset,
  DirectorPresetId,
  FramingMode,
  MotionPreset,
  QuickReelAspectRatio,
  QuickReelResolution,
  ReelMediaClip,
  TimedCaptionCue,
  TimelineSegment,
  TransitionPreset,
  VisualFilterId,
  WatermarkPosition,
} from './types';

export const DEFAULT_AUDIO_MIX_CONFIG: AudioMixConfig = {
  voiceoverStartDelaySec: 0,
  bgmTrimStartSec: 0,
  bgmFadeInEnabled: true,
  bgmFadeOutEnabled: true,
  bgmDuckingEnabled: true,
};

export const CAPTION_ANIMATION_OPTIONS: Array<{
  id: CaptionAnimationStyle;
  label: string;
  description: string;
}> = [
  { id: 'static', label: 'Static Clean', description: 'Crisp readable subtitle line' },
  {
    id: 'karaoke',
    label: 'Word Highlight (Karaoke)',
    description: 'Highlights active word in sync',
  },
  { id: 'pop_in', label: 'Pop-In', description: 'Smooth entrance scale & fade' },
];

export const CAPTION_VISUAL_PRESETS: Array<{
  id: CaptionVisualPreset;
  label: string;
  description: string;
}> = [
  {
    id: 'bold_yellow_hook',
    label: 'Bold Yellow Hook',
    description: 'White bold ink + yellow active hook & stroke',
  },
  {
    id: 'clean_dark_pill',
    label: 'Clean Dark Pill',
    description: 'White text on frosted dark rounded badge',
  },
  {
    id: 'minimal_shadow',
    label: 'Minimal Shadow',
    description: 'Box-free clean typography with soft shadow',
  },
];

export function applyCaptionVisualPreset(
  preset: CaptionVisualPreset,
  current: CaptionStyleConfig,
): CaptionStyleConfig {
  switch (preset) {
    case 'bold_yellow_hook':
      return {
        ...current,
        visualPreset: preset,
        textColor: '#ffffff',
        highlightPill: false,
      };
    case 'clean_dark_pill':
      return {
        ...current,
        visualPreset: preset,
        textColor: '#ffffff',
        highlightPill: true,
      };
    case 'minimal_shadow':
      return {
        ...current,
        visualPreset: preset,
        textColor: '#ffffff',
        highlightPill: false,
      };
  }
}

export const MOTION_PRESET_SEQUENCE: MotionPreset[] = [
  'slow_zoom_in',
  'slow_zoom_out',
  'gentle_pan_left',
  'gentle_pan_right',
];

export const ALL_MOTION_PRESETS: MotionPreset[] = [
  'none',
  'slow_zoom_in',
  'slow_zoom_out',
  'gentle_pan_left',
  'gentle_pan_right',
];

export const MOTION_PRESET_LABELS: Record<MotionPreset, string> = {
  none: 'None',
  slow_zoom_in: 'Slow Zoom In',
  slow_zoom_out: 'Slow Zoom Out',
  gentle_pan_left: 'Pan Left',
  gentle_pan_right: 'Pan Right',
};

export const MOTION_PRESET_SHORT_LABELS: Record<MotionPreset, string> = {
  none: 'Static',
  slow_zoom_in: 'Zoom In',
  slow_zoom_out: 'Zoom Out',
  gentle_pan_left: 'Pan L',
  gentle_pan_right: 'Pan R',
};

export const ALL_TRANSITION_PRESETS: TransitionPreset[] = [
  'none',
  'crossfade',
  'slide_left',
  'slide_up',
  'zoom_fade',
];

export const TRANSITION_PRESET_LABELS: Record<TransitionPreset, string> = {
  none: 'None (Hard Cut)',
  crossfade: 'Crossfade (0.5s)',
  slide_left: 'Slide Left (0.5s)',
  slide_up: 'Slide Up (0.5s)',
  zoom_fade: 'Soft Zoom Fade (0.5s)',
};

export const FRAMING_MODE_OPTIONS: Array<{
  id: FramingMode;
  label: string;
  description: string;
}> = [
  {
    id: 'cover',
    label: 'Cover (Fill Screen)',
    description: 'Smart center-crop filling entire frame',
  },
  {
    id: 'fit_blur',
    label: 'Fit + Blur Background',
    description: 'Full uncropped media with soft blurred backdrop',
  },
];

export const VISUAL_FILTER_OPTIONS: Array<{
  id: VisualFilterId;
  label: string;
  cssFilter: string;
}> = [
  { id: 'normal', label: 'Normal (Original)', cssFilter: 'none' },
  {
    id: 'warm_cinematic',
    label: 'Warm Cinematic',
    cssFilter: 'contrast(1.06) saturate(1.16) sepia(0.18) brightness(1.02)',
  },
  {
    id: 'crisp_contrast',
    label: 'Crisp High-Contrast',
    cssFilter: 'contrast(1.18) saturate(1.12) brightness(1.03)',
  },
  {
    id: 'subtle_vintage',
    label: 'Subtle Vintage',
    cssFilter: 'contrast(0.95) saturate(0.82) sepia(0.28) brightness(1.04)',
  },
  {
    id: 'bw_classic',
    label: 'B&W Classic',
    cssFilter: 'grayscale(1) contrast(1.16) brightness(1.02)',
  },
];

export function getVisualFilterCss(filterId: VisualFilterId): string {
  return VISUAL_FILTER_OPTIONS.find((f) => f.id === filterId)?.cssFilter ?? 'none';
}

export const DIRECTOR_PRESET_OPTIONS: Array<{
  id: DirectorPresetId;
  label: string;
  description: string;
}> = [
  {
    id: 'balanced_story',
    label: 'Balanced Story',
    description: 'Intro card -> evenly paced alternating motion -> ending CTA',
  },
  {
    id: 'fast_reel',
    label: 'Fast Reel / Hook',
    description: 'Punchy 1.8s–2.5s opening clips -> longer hold on final clip',
  },
  {
    id: 'calm_info',
    label: 'Calm / Informational',
    description: 'Relaxed 4s–5s pacing with gentle zoom-in/out only',
  },
];

export const CROSSFADE_DURATION_SEC = 0.5;
export const DEFAULT_CLIP_DURATION_SEC = 3;

export function getCanvasDimensions(
  aspectRatio: QuickReelAspectRatio,
  resolution: QuickReelResolution,
): { width: number; height: number } {
  const isFhd = resolution === '1080p';
  switch (aspectRatio) {
    case '9:16':
      return isFhd ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
    case '16:9':
      return isFhd ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
    case '1:1':
      return isFhd ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
  }
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function easeInOutCubic(t: number): number {
  const x = clampNumber(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function roundDuration(sec: number): number {
  return Math.round(clampNumber(sec, 0.5, 600) * 100) / 100;
}

export function roundTimestampSec(sec: number): number {
  return Math.round(clampNumber(sec, 0, 36000) * 100) / 100;
}

export function generateAutoEdlClips(
  clips: ReelMediaClip[],
  voiceoverDurationSec: number | null,
): ReelMediaClip[] {
  if (clips.length === 0) return [];

  const hasVoiceover =
    typeof voiceoverDurationSec === 'number' &&
    Number.isFinite(voiceoverDurationSec) &&
    voiceoverDurationSec > 0.5;

  const perClipSec = hasVoiceover
    ? Math.max(0.8, roundDuration(voiceoverDurationSec / clips.length))
    : DEFAULT_CLIP_DURATION_SEC;

  return clips.map((clip, index) => ({
    ...clip,
    durationSec: perClipSec,
    motionPreset: MOTION_PRESET_SEQUENCE[index % MOTION_PRESET_SEQUENCE.length],
    transitionToNext: clip.transitionToNext || 'crossfade',
  }));
}

export interface SmartDirectorOptions {
  directorPreset: DirectorPresetId;
  voiceoverDurationSec: number | null;
  hasLogo: boolean;
  includeIntroCard: boolean;
  introTitleText: string;
  includeOutroCard: boolean;
  outroCtaText: string;
  defaultFramingMode?: FramingMode;
  defaultTransition?: TransitionPreset;
}

export function generateSmartEdlClips(
  existingClips: ReelMediaClip[],
  options: SmartDirectorOptions,
): ReelMediaClip[] {
  const baseMedia = existingClips.filter(
    (c) => c.kind === 'image' || c.kind === 'video' || c.kind === 'json_scene',
  );
  if (baseMedia.length === 0 && !options.includeIntroCard && !options.includeOutroCard) {
    return [];
  }

  const {
    directorPreset,
    voiceoverDurationSec,
    hasLogo,
    includeIntroCard,
    introTitleText,
    includeOutroCard,
    outroCtaText,
    defaultFramingMode,
    defaultTransition,
  } = options;

  const hasVoiceover =
    typeof voiceoverDurationSec === 'number' &&
    Number.isFinite(voiceoverDurationSec) &&
    voiceoverDurationSec > 0.5;

  const cardDefaultDur =
    directorPreset === 'fast_reel' ? 2.0 : directorPreset === 'calm_info' ? 3.0 : 2.5;

  let introDuration = includeIntroCard ? cardDefaultDur : 0;
  let outroDuration = includeOutroCard ? cardDefaultDur : 0;

  if (hasVoiceover && baseMedia.length > 0) {
    const maxCardBudget = voiceoverDurationSec * 0.35;
    const totalCardDur = introDuration + outroDuration;
    if (totalCardDur > maxCardBudget && totalCardDur > 0) {
      const scale = maxCardBudget / totalCardDur;
      if (includeIntroCard) introDuration = Math.max(1.0, roundDuration(introDuration * scale));
      if (includeOutroCard) outroDuration = Math.max(1.0, roundDuration(outroDuration * scale));
    }
  }

  const remainingForMedia = hasVoiceover
    ? Math.max(baseMedia.length * 1.0, voiceoverDurationSec - introDuration - outroDuration)
    : null;

  const styledMedia: ReelMediaClip[] = baseMedia.map((clip, idx) => {
    const isJsonScene = clip.kind === 'json_scene';
    const jsonBaseDur = clip.jsonScene?.defaultDurationSec || DEFAULT_CLIP_DURATION_SEC;
    let durationSec = isJsonScene ? jsonBaseDur : DEFAULT_CLIP_DURATION_SEC;
    let motionPreset: MotionPreset = isJsonScene
      ? clip.motionPreset || 'none'
      : MOTION_PRESET_SEQUENCE[idx % MOTION_PRESET_SEQUENCE.length];
    let transitionToNext: TransitionPreset = defaultTransition || 'crossfade';

    if (directorPreset === 'balanced_story') {
      durationSec = remainingForMedia
        ? Math.max(1.0, roundDuration(remainingForMedia / baseMedia.length))
        : isJsonScene
          ? jsonBaseDur
          : DEFAULT_CLIP_DURATION_SEC;
      motionPreset = isJsonScene
        ? clip.motionPreset || 'none'
        : MOTION_PRESET_SEQUENCE[idx % MOTION_PRESET_SEQUENCE.length];
      transitionToNext = defaultTransition || 'crossfade';
    } else if (directorPreset === 'fast_reel') {
      const isLast = idx === baseMedia.length - 1;
      if (remainingForMedia) {
        if (baseMedia.length === 1) {
          durationSec = Math.max(1.5, roundDuration(remainingForMedia));
        } else {
          const weightSum = (baseMedia.length - 1) * 1.0 + 1.65;
          const unit = remainingForMedia / weightSum;
          durationSec = Math.max(1.2, roundDuration(isLast ? unit * 1.65 : unit));
        }
      } else {
        durationSec = isLast ? 4.0 : idx % 2 === 0 ? 1.8 : 2.2;
      }
      motionPreset = isJsonScene
        ? clip.motionPreset || 'none'
        : MOTION_PRESET_SEQUENCE[idx % MOTION_PRESET_SEQUENCE.length];
      if (!defaultTransition) {
        transitionToNext = idx % 2 === 0 ? 'slide_left' : 'crossfade';
      }
    } else {
      durationSec = remainingForMedia
        ? Math.max(2.0, roundDuration(remainingForMedia / baseMedia.length))
        : isJsonScene
          ? Math.max(4.0, jsonBaseDur)
          : idx % 2 === 0
            ? 4.5
            : 5.0;
      motionPreset = isJsonScene
        ? clip.motionPreset || 'none'
        : idx % 2 === 0
          ? 'slow_zoom_in'
          : 'slow_zoom_out';
      transitionToNext = defaultTransition || 'crossfade';
    }

    return {
      ...clip,
      framingMode: defaultFramingMode || clip.framingMode || 'cover',
      durationSec,
      motionPreset,
      transitionToNext,
    };
  });

  const result: ReelMediaClip[] = [];

  if (includeIntroCard) {
    result.push({
      id: `qcard_intro_${Date.now()}`,
      name: 'Intro Title Card',
      kind: 'intro_card',
      mimeType: 'text/plain',
      objectUrl: '',
      nativeDurationSec: null,
      durationSec: introDuration,
      framingMode: 'cover',
      motionPreset: 'slow_zoom_in',
      transitionToNext:
        defaultTransition || (directorPreset === 'fast_reel' ? 'slide_left' : 'crossfade'),
      caption: '',
      cardTitle: introTitleText.trim() || 'Quick Reel Story',
      cardSubtitle: hasLogo ? 'Presented by your brand' : undefined,
    });
  }

  result.push(...styledMedia);

  if (includeOutroCard) {
    result.push({
      id: `qcard_outro_${Date.now() + 1}`,
      name: 'Outro CTA Card',
      kind: 'outro_card',
      mimeType: 'text/plain',
      objectUrl: '',
      nativeDurationSec: null,
      durationSec: outroDuration,
      framingMode: 'cover',
      motionPreset: 'slow_zoom_out',
      transitionToNext: 'none',
      caption: '',
      cardTitle: outroCtaText.trim() || 'Follow / Subscribe',
      cardSubtitle: 'Thanks for watching',
    });
  }

  return result;
}

export function buildTimelineSegments(clips: ReelMediaClip[]): {
  segments: TimelineSegment[];
  totalDurationSec: number;
} {
  let cursor = 0;
  const segments: TimelineSegment[] = clips.map((clip, index) => {
    const duration = clampNumber(clip.durationSec || DEFAULT_CLIP_DURATION_SEC, 0.5, 600);
    const startSec = cursor;
    const endSec = startSec + duration;
    cursor = endSec;
    const prevClip = index > 0 ? clips[index - 1] : null;
    const prevTransition = prevClip?.transitionToNext ?? 'crossfade';
    const nextTransition = clip.transitionToNext ?? 'crossfade';
    const fadeWindow = Math.min(CROSSFADE_DURATION_SEC, duration * 0.4);
    return {
      clip,
      index,
      startSec,
      endSec,
      fadeInSec: index > 0 && prevTransition !== 'none' ? fadeWindow : 0,
      fadeOutSec: index < clips.length - 1 && nextTransition !== 'none' ? fadeWindow : 0,
    };
  });

  return {
    segments,
    totalDurationSec: cursor,
  };
}

export interface TimelineBlockLayout {
  clipId: string;
  index: number;
  leftPx: number;
  widthPx: number;
  startSec: number;
  endSec: number;
}

export function computeTimelineStripLayout(
  segments: TimelineSegment[],
  totalDurationSec: number,
  currentTimeSec: number,
): {
  blocks: TimelineBlockLayout[];
  totalWidthPx: number;
  playheadPx: number;
} {
  if (segments.length === 0 || totalDurationSec <= 0) {
    return { blocks: [], totalWidthPx: 0, playheadPx: 0 };
  }

  const baseTrackPx = Math.max(320, segments.length * 108);
  const minBlockPx = 88;
  let cursorPx = 0;
  const blocks: TimelineBlockLayout[] = segments.map((seg) => {
    const dur = Math.max(0.5, seg.endSec - seg.startSec);
    const rawW = (dur / totalDurationSec) * baseTrackPx;
    const widthPx = Math.round(Math.max(minBlockPx, rawW));
    const block: TimelineBlockLayout = {
      clipId: seg.clip.id,
      index: seg.index,
      leftPx: cursorPx,
      widthPx,
      startSec: seg.startSec,
      endSec: seg.endSec,
    };
    cursorPx += widthPx;
    return block;
  });

  const clampedTime = clampNumber(currentTimeSec, 0, totalDurationSec);
  let playheadPx = cursorPx;
  for (const b of blocks) {
    if (clampedTime <= b.endSec) {
      const segDur = Math.max(0.05, b.endSec - b.startSec);
      const localFrac = clampNumber((clampedTime - b.startSec) / segDur, 0, 1);
      playheadPx = b.leftPx + localFrac * b.widthPx;
      break;
    }
  }

  return {
    blocks,
    totalWidthPx: cursorPx,
    playheadPx: Math.round(playheadPx * 10) / 10,
  };
}

export function computeClipTransform(
  preset: MotionPreset,
  rawProgress: number,
): { scale: number; offsetXNorm: number; offsetYNorm: number } {
  if (preset === 'none') {
    return { scale: 1, offsetXNorm: 0, offsetYNorm: 0 };
  }

  const t = clampNumber(rawProgress, 0, 1);
  const eased = easeInOutCubic(t);

  switch (preset) {
    case 'slow_zoom_in':
      return {
        scale: 1.0 + 0.14 * eased,
        offsetXNorm: 0,
        offsetYNorm: 0,
      };
    case 'slow_zoom_out':
      return {
        scale: 1.14 - 0.14 * eased,
        offsetXNorm: 0,
        offsetYNorm: 0,
      };
    case 'gentle_pan_left':
      return {
        scale: 1.12,
        offsetXNorm: 0.045 - 0.09 * eased,
        offsetYNorm: 0,
      };
    case 'gentle_pan_right':
      return {
        scale: 1.12,
        offsetXNorm: -0.045 + 0.09 * eased,
        offsetYNorm: 0,
      };
  }
}

export function parseSrtTimestampToSec(rawTimestamp: string): number | null {
  const cleaned = rawTimestamp.trim().replace(',', '.');
  const match = /^(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/.exec(cleaned);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const millisStr = (match[4] || '0').padEnd(3, '0').slice(0, 3);
  const millis = Number(millisStr);
  if (
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes) ||
    !Number.isFinite(seconds) ||
    !Number.isFinite(millis)
  ) {
    return null;
  }
  return hours * 3600 + minutes * 60 + seconds + millis / 1000;
}

export function parseSrtOrLines(
  rawText: string,
  totalDurationSec: number,
  options?: {
    voiceoverDurationSec?: number | null;
    voiceoverStartDelaySec?: number;
  },
): { modeDetected: 'srt' | 'lines'; cues: TimedCaptionCue[] } {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return { modeDetected: 'lines', cues: [] };
  }

  const srtArrowRegex = /\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}/;
  if (srtArrowRegex.test(normalized)) {
    const blocks = normalized.split(/\n\s*\n+/);
    const cues: TimedCaptionCue[] = [];
    for (let i = 0; i < blocks.length; i += 1) {
      const lines = blocks[i]
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      if (lines.length === 0) continue;

      const timeLineIdx = lines.findIndex((line) => line.includes('-->'));
      if (timeLineIdx === -1) continue;

      const [rawStart, rawEnd] = lines[timeLineIdx].split('-->').map((part) => part.trim().split(/\s+/)[0]);
      const startSec = parseSrtTimestampToSec(rawStart || '');
      const endSec = parseSrtTimestampToSec(rawEnd || '');
      if (startSec === null || endSec === null || endSec <= startSec) continue;

      const text = lines
        .slice(timeLineIdx + 1)
        .join(' ')
        .replace(/<[^>]+>/g, '')
        .trim();
      if (!text) continue;

      cues.push({
        id: `srt-${cues.length + 1}`,
        startSec,
        endSec,
        text,
      });
    }
    return { modeDetected: 'srt', cues };
  }

  const lines = normalized
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { modeDetected: 'lines', cues: [] };
  }

  const voDur = options?.voiceoverDurationSec ?? null;
  const hasVo = voDur !== null && voDur > 0.5;
  const startOffset = hasVo ? clampNumber(options?.voiceoverStartDelaySec ?? 0, 0, 3.0) : 0;
  const safeTotal = hasVo
    ? Math.max(0.5, voDur)
    : totalDurationSec > 0.5
      ? totalDurationSec
      : lines.length * DEFAULT_CLIP_DURATION_SEC;
  const sliceSec = safeTotal / lines.length;

  const cues: TimedCaptionCue[] = lines.map((line, index) => ({
    id: `line-${index + 1}`,
    startSec: roundTimestampSec(startOffset + index * sliceSec),
    endSec: roundTimestampSec(startOffset + (index + 1) * sliceSec),
    text: line,
  }));

  return { modeDetected: 'lines', cues };
}

export function formatSrtTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const millis = Math.round((safe - Math.floor(safe)) * 1000) % 1000;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
}

export function serializeCuesToSrt(cues: TimedCaptionCue[]): string {
  return cues
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(Math.max(cue.startSec + 0.3, cue.endSec))}\n${cue.text.trim()}`,
    )
    .join('\n\n');
}

export function shiftCaptionCueTiming(
  cues: TimedCaptionCue[],
  cueIndex: number,
  patch: { text?: string; startDeltaSec?: number; endDeltaSec?: number },
): TimedCaptionCue[] {
  return cues.map((cue, idx) => {
    if (idx !== cueIndex) return cue;
    const nextStart =
      patch.startDeltaSec !== undefined
        ? Math.max(0, roundTimestampSec(cue.startSec + patch.startDeltaSec))
        : cue.startSec;
    const baseEnd =
      patch.endDeltaSec !== undefined
        ? roundTimestampSec(cue.endSec + patch.endDeltaSec)
        : cue.endSec;
    const nextEnd = Math.max(roundTimestampSec(nextStart + 0.3), baseEnd);
    return {
      ...cue,
      startSec: nextStart,
      endSec: nextEnd,
      text: patch.text !== undefined ? patch.text : cue.text,
    };
  });
}

export function matchClipsDurationToTarget(
  clips: ReelMediaClip[],
  targetTotalDurationSec: number,
): ReelMediaClip[] {
  if (clips.length === 0 || !Number.isFinite(targetTotalDurationSec) || targetTotalDurationSec <= 0.5) {
    return clips;
  }
  const currentTotal = clips.reduce((acc, c) => acc + Math.max(0.5, c.durationSec), 0);
  if (currentTotal <= 0) return clips;

  const scale = targetTotalDurationSec / currentTotal;
  const scaled = clips.map((clip) => ({
    ...clip,
    durationSec: Math.max(0.8, roundTimestampSec(clip.durationSec * scale)),
  }));

  const newTotal = scaled.reduce((acc, c) => acc + c.durationSec, 0);
  const diff = roundTimestampSec(targetTotalDurationSec - newTotal);
  const lastIdx = scaled.length - 1;
  if (Math.abs(diff) >= 0.05 && lastIdx >= 0) {
    scaled[lastIdx] = {
      ...scaled[lastIdx],
      durationSec: Math.max(0.8, roundTimestampSec(scaled[lastIdx].durationSec + diff)),
    };
  }
  return scaled;
}

export interface AudioMixSchedule {
  voiceover: {
    shouldPlay: boolean;
    delayFromNowSec: number;
    bufferOffsetSec: number;
    playDurationSec: number;
    gain: number;
    activeStartSec: number;
    activeEndSec: number;
  };
  bgm: {
    shouldPlay: boolean;
    loopOffsetSec: number;
    playDurationSec: number;
    gainKeyframes: Array<{ atRelSec: number; gain: number }>;
  };
}

export function computeBgmGainEnvelopeAt(
  timelineSec: number,
  totalDurationSec: number,
  voiceoverActiveStartSec: number | null,
  voiceoverActiveEndSec: number | null,
  baseGain: number,
  audioMix: AudioMixConfig,
): number {
  const safeBase = clampNumber(baseGain, 0, 1);
  if (safeBase <= 0 || totalDurationSec <= 0) return 0;

  const t = clampNumber(timelineSec, 0, totalDurationSec);
  const fadeInMult = audioMix.bgmFadeInEnabled ? clampNumber(t / 0.5, 0, 1) : 1;
  const fadeOutMult = audioMix.bgmFadeOutEnabled
    ? clampNumber((totalDurationSec - t) / 1.0, 0, 1)
    : 1;

  let duckMult = 1;
  if (
    audioMix.bgmDuckingEnabled &&
    voiceoverActiveStartSec !== null &&
    voiceoverActiveEndSec !== null &&
    voiceoverActiveEndSec > voiceoverActiveStartSec
  ) {
    const duckRampIn = 0.25;
    const duckRampOut = 0.4;
    if (t >= voiceoverActiveStartSec && t <= voiceoverActiveEndSec) {
      const enterProgress = clampNumber((t - voiceoverActiveStartSec) / duckRampIn, 0, 1);
      duckMult = 1 - 0.5 * enterProgress;
    } else if (t > voiceoverActiveEndSec && t < voiceoverActiveEndSec + duckRampOut) {
      const exitProgress = clampNumber((t - voiceoverActiveEndSec) / duckRampOut, 0, 1);
      duckMult = 0.5 + 0.5 * exitProgress;
    }
  }

  return Math.round(safeBase * fadeInMult * fadeOutMult * duckMult * 10000) / 10000;
}

export function computeAudioMixSchedule(params: {
  offsetSec: number;
  totalDurationSec: number;
  voiceoverDurationSec: number | null;
  bgmDurationSec: number | null;
  voiceoverVolume: number;
  bgmVolume: number;
  audioMix: AudioMixConfig;
}): AudioMixSchedule {
  const {
    offsetSec,
    totalDurationSec,
    voiceoverDurationSec,
    bgmDurationSec,
    voiceoverVolume,
    bgmVolume,
    audioMix,
  } = params;

  const safeOffset = clampNumber(offsetSec, 0, Math.max(0, totalDurationSec));
  const voDelay = clampNumber(audioMix.voiceoverStartDelaySec, 0, 3.0);
  const hasVo = voiceoverDurationSec !== null && voiceoverDurationSec > 0.05;
  const voEnd = hasVo ? Math.min(totalDurationSec, voDelay + voiceoverDurationSec) : 0;

  let voPlan: AudioMixSchedule['voiceover'] = {
    shouldPlay: false,
    delayFromNowSec: 0,
    bufferOffsetSec: 0,
    playDurationSec: 0,
    gain: clampNumber(voiceoverVolume / 100, 0, 1),
    activeStartSec: voDelay,
    activeEndSec: voEnd,
  };

  if (hasVo && safeOffset < voEnd && totalDurationSec > voDelay) {
    if (safeOffset < voDelay) {
      const playDur = Math.min(voiceoverDurationSec, totalDurationSec - voDelay);
      if (playDur > 0.05) {
        voPlan = {
          shouldPlay: true,
          delayFromNowSec: roundTimestampSec(voDelay - safeOffset),
          bufferOffsetSec: 0,
          playDurationSec: roundTimestampSec(playDur),
          gain: clampNumber(voiceoverVolume / 100, 0, 1),
          activeStartSec: voDelay,
          activeEndSec: voEnd,
        };
      }
    } else {
      const bufOff = safeOffset - voDelay;
      const playDur = Math.min(voiceoverDurationSec - bufOff, totalDurationSec - safeOffset);
      if (playDur > 0.05) {
        voPlan = {
          shouldPlay: true,
          delayFromNowSec: 0,
          bufferOffsetSec: roundTimestampSec(bufOff),
          playDurationSec: roundTimestampSec(playDur),
          gain: clampNumber(voiceoverVolume / 100, 0, 1),
          activeStartSec: voDelay,
          activeEndSec: voEnd,
        };
      }
    }
  }

  const hasBgm = bgmDurationSec !== null && bgmDurationSec > 0.05 && totalDurationSec > safeOffset;
  if (!hasBgm) {
    return {
      voiceover: voPlan,
      bgm: {
        shouldPlay: false,
        loopOffsetSec: 0,
        playDurationSec: 0,
        gainKeyframes: [],
      },
    };
  }

  const trimStart = clampNumber(audioMix.bgmTrimStartSec, 0, Math.max(0, bgmDurationSec - 0.1));
  const loopOffsetSec = (trimStart + safeOffset) % bgmDurationSec;
  const playDurationSec = Math.max(0.05, totalDurationSec - safeOffset);
  const baseBgmGain = clampNumber(bgmVolume / 100, 0, 1);

  const rawPoints = [
    safeOffset,
    0.5,
    hasVo ? voDelay : -1,
    hasVo ? Math.min(voEnd, voDelay + 0.25) : -1,
    hasVo ? voEnd : -1,
    hasVo ? Math.min(totalDurationSec, voEnd + 0.4) : -1,
    audioMix.bgmFadeOutEnabled ? Math.max(0, totalDurationSec - 1.0) : -1,
    totalDurationSec,
  ]
    .filter((p) => p >= safeOffset && p <= totalDurationSec)
    .sort((a, b) => a - b);

  const uniquePoints: number[] = [];
  for (const pt of rawPoints) {
    const rounded = roundTimestampSec(pt);
    if (uniquePoints.length === 0 || Math.abs(uniquePoints[uniquePoints.length - 1] - rounded) >= 0.02) {
      uniquePoints.push(rounded);
    }
  }

  const gainKeyframes = uniquePoints.map((absTimeSec) => ({
    atRelSec: Math.max(0, roundTimestampSec(absTimeSec - safeOffset)),
    gain: computeBgmGainEnvelopeAt(
      absTimeSec,
      totalDurationSec,
      hasVo ? voDelay : null,
      hasVo ? voEnd : null,
      baseBgmGain,
      audioMix,
    ),
  }));

  return {
    voiceover: voPlan,
    bgm: {
      shouldPlay: true,
      loopOffsetSec: roundTimestampSec(loopOffsetSec),
      playDurationSec: roundTimestampSec(playDurationSec),
      gainKeyframes,
    },
  };
}

export interface ScheduledClipAudioSegment {
  clipId: string;
  objectUrl: string;
  delayFromNowSec: number;
  bufferOffsetSec: number;
  playDurationSec: number;
}

export function computeClipAudioSegmentsSchedule(params: {
  segments: TimelineSegment[];
  offsetSec: number;
  totalDurationSec: number;
  clipAudioDurations: Map<string, number>;
}): ScheduledClipAudioSegment[] {
  const { segments, offsetSec, totalDurationSec, clipAudioDurations } = params;
  if (segments.length === 0 || totalDurationSec <= 0) return [];
  const safeOffset = clampNumber(offsetSec, 0, Math.max(0, totalDurationSec));
  const scheduled: ScheduledClipAudioSegment[] = [];

  for (const seg of segments) {
    if (seg.clip.kind !== 'video' || !seg.clip.objectUrl) continue;
    const srcDur = clipAudioDurations.get(seg.clip.id);
    if (typeof srcDur !== 'number' || !Number.isFinite(srcDur) || srcDur <= 0.05) continue;

    const winStart = Math.max(safeOffset, seg.startSec);
    const winEnd = Math.min(totalDurationSec, seg.endSec);
    const playDur = winEnd - winStart;
    if (playDur <= 0.05) continue;

    const segLocalOffset = Math.max(0, winStart - seg.startSec);
    scheduled.push({
      clipId: seg.clip.id,
      objectUrl: seg.clip.objectUrl,
      delayFromNowSec: roundTimestampSec(winStart - safeOffset),
      bufferOffsetSec: roundTimestampSec(segLocalOffset % srcDur),
      playDurationSec: roundTimestampSec(playDur),
    });
  }

  return scheduled;
}

export interface ActiveClipRenderState {
  segment: TimelineSegment;
  alpha: number;
  progress: number;
  localTimeSec: number;
  slideXNorm: number;
  slideYNorm: number;
  transitionScale: number;
}

/**
 * Resolves visible clip layers at timeSec with smooth easeInOutCubic transitions:
 * none (hard cut), crossfade, slide_left, slide_up, zoom_fade.
 */
export function resolveActiveClipStatesAtTime(
  segments: TimelineSegment[],
  timeSec: number,
): ActiveClipRenderState[] {
  if (segments.length === 0) return [];
  const lastSegment = segments[segments.length - 1];
  const totalSec = lastSegment.endSec;
  const clampedTime = clampNumber(timeSec, 0, Math.max(0, totalSec - 0.0001));

  const activeIdx = segments.findIndex(
    (seg) => clampedTime >= seg.startSec && clampedTime < seg.endSec,
  );
  const currentIdx = activeIdx === -1 ? segments.length - 1 : activeIdx;
  const current = segments[currentIdx];
  const duration = Math.max(0.05, current.endSec - current.startSec);
  const localTime = clampNumber(clampedTime - current.startSec, 0, duration);
  const progress = clampNumber(localTime / duration, 0, 1);

  if (currentIdx > 0 && current.fadeInSec > 0 && localTime < current.fadeInSec) {
    const prev = segments[currentIdx - 1];
    const transitionType = prev.clip.transitionToNext || 'crossfade';
    const linearBlend = clampNumber(localTime / current.fadeInSec, 0, 1);
    const eased = easeInOutCubic(linearBlend);
    const prevDuration = Math.max(0.05, prev.endSec - prev.startSec);

    if (transitionType === 'slide_left') {
      return [
        {
          segment: prev,
          alpha: 1,
          progress: 1,
          localTimeSec: prevDuration,
          slideXNorm: -eased,
          slideYNorm: 0,
          transitionScale: 1,
        },
        {
          segment: current,
          alpha: 1,
          progress,
          localTimeSec: localTime,
          slideXNorm: 1 - eased,
          slideYNorm: 0,
          transitionScale: 1,
        },
      ];
    }

    if (transitionType === 'slide_up') {
      return [
        {
          segment: prev,
          alpha: 1,
          progress: 1,
          localTimeSec: prevDuration,
          slideXNorm: 0,
          slideYNorm: -eased,
          transitionScale: 1,
        },
        {
          segment: current,
          alpha: 1,
          progress,
          localTimeSec: localTime,
          slideXNorm: 0,
          slideYNorm: 1 - eased,
          transitionScale: 1,
        },
      ];
    }

    if (transitionType === 'zoom_fade') {
      return [
        {
          segment: prev,
          alpha: 1 - eased,
          progress: 1,
          localTimeSec: prevDuration,
          slideXNorm: 0,
          slideYNorm: 0,
          transitionScale: 1 + 0.08 * eased,
        },
        {
          segment: current,
          alpha: eased,
          progress,
          localTimeSec: localTime,
          slideXNorm: 0,
          slideYNorm: 0,
          transitionScale: 1.08 - 0.08 * eased,
        },
      ];
    }

    if (transitionType === 'crossfade') {
      return [
        {
          segment: prev,
          alpha: 1 - eased,
          progress: 1,
          localTimeSec: prevDuration,
          slideXNorm: 0,
          slideYNorm: 0,
          transitionScale: 1,
        },
        {
          segment: current,
          alpha: eased,
          progress,
          localTimeSec: localTime,
          slideXNorm: 0,
          slideYNorm: 0,
          transitionScale: 1,
        },
      ];
    }
  }

  return [
    {
      segment: current,
      alpha: 1,
      progress,
      localTimeSec: localTime,
      slideXNorm: 0,
      slideYNorm: 0,
      transitionScale: 1,
    },
  ];
}

export interface ActiveCaptionState {
  text: string;
  startSec: number;
  endSec: number;
  elapsedSec: number;
  progress: number;
  activeWordIndex: number;
}

export function resolveActiveCaptionState(
  timeSec: number,
  segments: TimelineSegment[],
  globalCues: TimedCaptionCue[],
): ActiveCaptionState | null {
  const activeSeg = segments.find(
    (seg) => timeSec >= seg.startSec && timeSec < seg.endSec,
  );
  let text = '';
  let startSec = 0;
  let endSec = 0;

  if (activeSeg && activeSeg.clip.caption.trim()) {
    text = activeSeg.clip.caption.trim();
    startSec = activeSeg.startSec;
    endSec = activeSeg.endSec;
  } else {
    const cue = globalCues.find(
      (item) => timeSec >= item.startSec && timeSec < item.endSec,
    );
    if (!cue || !cue.text.trim()) return null;
    text = cue.text.trim();
    startSec = cue.startSec;
    endSec = cue.endSec;
  }

  const duration = Math.max(0.1, endSec - startSec);
  const elapsedSec = clampNumber(timeSec - startSec, 0, duration);
  const progress = clampNumber(elapsedSec / duration, 0, 1);
  const words = text.split(/\s+/).filter(Boolean);
  const activeWordIndex =
    words.length > 0 ? Math.min(words.length - 1, Math.floor(progress * words.length)) : 0;

  return {
    text,
    startSec,
    endSec,
    elapsedSec,
    progress,
    activeWordIndex,
  };
}

export function resolveActiveCaptionText(
  timeSec: number,
  segments: TimelineSegment[],
  globalCues: TimedCaptionCue[],
): string {
  return resolveActiveCaptionState(timeSec, segments, globalCues)?.text ?? '';
}

export { detectBestRecorderMimeType } from './exportEngine';
export type { RecorderFormatChoice } from './exportEngine';

export function formatTimeMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface CanvasDrawableMedia {
  width: number;
  height: number;
  element: CanvasImageSource;
}

/**
 * Generates or retrieves a lightweight offscreen blurred background canvas for fast 30 FPS Fit+Blur rendering.
 */
function getOrCreateBlurredBackdropCanvas(
  media: CanvasDrawableMedia,
  cacheKey: string,
  canvasWidth: number,
  canvasHeight: number,
  blurCache?: Map<string, HTMLCanvasElement>,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;

  if (blurCache && blurCache.has(cacheKey)) {
    return blurCache.get(cacheKey)!;
  }

  // Render into tiny offscreen canvas (~180px) so blur runs effortlessly even on low-RAM Android
  const scaleDown = 180 / Math.max(canvasWidth, canvasHeight);
  const bw = Math.max(48, Math.round(canvasWidth * scaleDown));
  const bh = Math.max(48, Math.round(canvasHeight * scaleDown));

  const off = document.createElement('canvas');
  off.width = bw;
  off.height = bh;
  const octx = off.getContext('2d');
  if (!octx) return null;

  const mediaRatio = media.width / media.height;
  const targetRatio = bw / bh;
  let drawW = bw;
  let drawH = bh;
  if (mediaRatio > targetRatio) {
    drawH = bh;
    drawW = bh * mediaRatio;
  } else {
    drawW = bw;
    drawH = bw / mediaRatio;
  }

  const hasCssFilter = typeof octx.filter === 'string';
  octx.save();
  if (hasCssFilter) {
    octx.filter = 'blur(8px) brightness(0.62)';
  }
  octx.translate(bw / 2, bh / 2);
  octx.scale(1.14, 1.14);
  octx.drawImage(media.element, -drawW / 2, -drawH / 2, drawW, drawH);
  octx.restore();

  if (!hasCssFilter) {
    octx.fillStyle = 'rgba(9, 9, 11, 0.42)';
    octx.fillRect(0, 0, bw, bh);
  }

  if (blurCache && cacheKey) {
    blurCache.set(cacheKey, off);
  }

  return off;
}

export function drawCoverTransformedMedia(
  ctx: CanvasRenderingContext2D,
  media: CanvasDrawableMedia,
  canvasWidth: number,
  canvasHeight: number,
  motionPreset: MotionPreset,
  progress: number,
  alpha: number,
  slideXNorm = 0,
  slideYNorm = 0,
  transitionScale = 1,
  cssFilter = 'none',
): void {
  if (!media.width || !media.height || alpha <= 0) return;

  const { scale, offsetXNorm, offsetYNorm } = computeClipTransform(motionPreset, progress);
  const mediaRatio = media.width / media.height;
  const canvasRatio = canvasWidth / canvasHeight;

  let drawW = canvasWidth;
  let drawH = canvasHeight;
  if (mediaRatio > canvasRatio) {
    drawH = canvasHeight;
    drawW = canvasHeight * mediaRatio;
  } else {
    drawW = canvasWidth;
    drawH = canvasWidth / mediaRatio;
  }

  ctx.save();
  ctx.globalAlpha = clampNumber(alpha, 0, 1);
  if (cssFilter !== 'none' && 'filter' in ctx) {
    ctx.filter = cssFilter;
  }
  ctx.translate(
    canvasWidth / 2 + (offsetXNorm + slideXNorm) * canvasWidth,
    canvasHeight / 2 + (offsetYNorm + slideYNorm) * canvasHeight,
  );
  ctx.scale(scale * transitionScale, scale * transitionScale);
  ctx.drawImage(media.element, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

export function drawFitBlurTransformedMedia(
  ctx: CanvasRenderingContext2D,
  media: CanvasDrawableMedia,
  clipId: string,
  isStaticImage: boolean,
  canvasWidth: number,
  canvasHeight: number,
  motionPreset: MotionPreset,
  progress: number,
  alpha: number,
  slideXNorm = 0,
  slideYNorm = 0,
  transitionScale = 1,
  cssFilter = 'none',
  blurCache?: Map<string, HTMLCanvasElement>,
): void {
  if (!media.width || !media.height || alpha <= 0) return;

  const { scale, offsetXNorm, offsetYNorm } = computeClipTransform(motionPreset, progress);
  const mediaRatio = media.width / media.height;
  const canvasRatio = canvasWidth / canvasHeight;

  // Contain calculation: entire photo/video visible without cropping or stretching
  let fitW = canvasWidth;
  let fitH = canvasHeight;
  if (mediaRatio > canvasRatio) {
    fitW = canvasWidth;
    fitH = canvasWidth / mediaRatio;
  } else {
    fitH = canvasHeight;
    fitW = canvasHeight * mediaRatio;
  }

  ctx.save();
  ctx.globalAlpha = clampNumber(alpha, 0, 1);
  if (cssFilter !== 'none' && 'filter' in ctx) {
    ctx.filter = cssFilter;
  }

  const centerX = canvasWidth / 2 + slideXNorm * canvasWidth;
  const centerY = canvasHeight / 2 + slideYNorm * canvasHeight;

  // 1. Blurred Cover Background
  const cacheKey = isStaticImage ? `${clipId}|${canvasWidth}x${canvasHeight}` : '';
  const blurredBg = getOrCreateBlurredBackdropCanvas(
    media,
    cacheKey,
    canvasWidth,
    canvasHeight,
    isStaticImage ? blurCache : undefined,
  );

  if (blurredBg) {
    ctx.drawImage(
      blurredBg,
      slideXNorm * canvasWidth,
      slideYNorm * canvasHeight,
      canvasWidth,
      canvasHeight,
    );
  } else {
    ctx.fillStyle = '#09090b';
    ctx.fillRect(
      slideXNorm * canvasWidth,
      slideYNorm * canvasHeight,
      canvasWidth,
      canvasHeight,
    );
  }

  // Subtle dark separation scrim so foreground stands out cleanly
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.fillRect(
    slideXNorm * canvasWidth,
    slideYNorm * canvasHeight,
    canvasWidth,
    canvasHeight,
  );

  // 2. Centered Foreground Media with smooth motion transform
  ctx.translate(
    centerX + offsetXNorm * canvasWidth * 0.45,
    centerY + offsetYNorm * canvasHeight * 0.45,
  );
  // Clamp motion scale gently inside Fit mode so frame edges remain cohesive
  const fitMotionScale = 1 + (scale - 1) * 0.45;
  ctx.scale(fitMotionScale * transitionScale, fitMotionScale * transitionScale);
  ctx.drawImage(media.element, -fitW / 2, -fitH / 2, fitW, fitH);
  ctx.restore();
}

export function drawVirtualTitleCard(
  ctx: CanvasRenderingContext2D,
  clip: ReelMediaClip,
  canvasWidth: number,
  canvasHeight: number,
  logo: CanvasDrawableMedia | null,
  progress: number,
  alpha: number,
  slideXNorm = 0,
  slideYNorm = 0,
  transitionScale = 1,
  cssFilter = 'none',
): void {
  if (alpha <= 0) return;
  const { scale } = computeClipTransform(clip.motionPreset, progress);
  const isIntro = clip.kind === 'intro_card';

  ctx.save();
  ctx.globalAlpha = clampNumber(alpha, 0, 1);
  if (cssFilter !== 'none' && 'filter' in ctx) {
    ctx.filter = cssFilter;
  }
  ctx.translate(
    canvasWidth / 2 + slideXNorm * canvasWidth,
    canvasHeight / 2 + slideYNorm * canvasHeight,
  );
  ctx.scale(scale * transitionScale, scale * transitionScale);

  const grad = ctx.createLinearGradient(-canvasWidth / 2, -canvasHeight / 2, canvasWidth / 2, canvasHeight / 2);
  if (isIntro) {
    grad.addColorStop(0, '#09090b');
    grad.addColorStop(0.55, '#064e3b');
    grad.addColorStop(1, '#09090b');
  } else {
    grad.addColorStop(0, '#09090b');
    grad.addColorStop(0.55, '#0f172a');
    grad.addColorStop(1, '#064e3b');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(-canvasWidth / 2, -canvasHeight / 2, canvasWidth, canvasHeight);

  const titleScale = canvasWidth / 720;
  const titleFontPx = Math.round(44 * titleScale);
  const subFontPx = Math.round(24 * titleScale);
  let textCenterY = 0;

  if (isIntro && logo && logo.width > 0 && logo.height > 0) {
    const logoW = Math.min(canvasWidth * 0.28, 220 * titleScale);
    const logoH = logoW / (logo.width / logo.height);
    ctx.drawImage(logo.element, -logoW / 2, -logoH - 28 * titleScale, logoW, logoH);
    textCenterY = 34 * titleScale;
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f4f4f5';
  ctx.font = `700 ${titleFontPx}px system-ui, -apple-system, sans-serif`;

  const lines = wrapTextLines(ctx, clip.cardTitle || clip.name, canvasWidth * 0.8);
  const lineHeight = Math.round(titleFontPx * 1.25);
  const startY = textCenterY - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, 0, startY + idx * lineHeight);
  });

  if (clip.cardSubtitle) {
    ctx.fillStyle = '#34d399';
    ctx.font = `600 ${subFontPx}px system-ui, -apple-system, sans-serif`;
    const subLines = wrapTextLines(ctx, clip.cardSubtitle, canvasWidth * 0.8);
    const subLineHeight = Math.round(subFontPx * 1.28);
    const subStartY = startY + lines.length * lineHeight + 16 * titleScale;
    subLines.forEach((subLine, sIdx) => {
      ctx.fillText(subLine, 0, subStartY + sIdx * subLineHeight);
    });
  }

  ctx.restore();
}

export function drawVignetteOverlay(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
): void {
  const cx = canvasWidth / 2;
  const cy = canvasHeight / 2;
  const outerR = Math.hypot(cx, cy);
  const grad = ctx.createRadialGradient(cx, cy, outerR * 0.42, cx, cy, outerR);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.46)');

  ctx.save();
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  ctx.restore();
}

export function drawWatermarkOverlay(
  ctx: CanvasRenderingContext2D,
  logo: CanvasDrawableMedia,
  canvasWidth: number,
  canvasHeight: number,
  position: WatermarkPosition,
  opacityPercent: number,
  sizePercent: number,
): void {
  if (!logo.width || !logo.height) return;
  const shortSide = Math.min(canvasWidth, canvasHeight);
  const targetWidth = shortSide * clampNumber(sizePercent, 5, 40) * 0.01;
  const aspect = logo.width / logo.height;
  const targetHeight = targetWidth / aspect;
  const margin = Math.round(shortSide * 0.04);

  let x = margin;
  let y = margin;
  if (position === 'top-right' || position === 'bottom-right') {
    x = canvasWidth - targetWidth - margin;
  }
  if (position === 'bottom-left' || position === 'bottom-right') {
    y = canvasHeight - targetHeight - margin;
  }

  ctx.save();
  ctx.globalAlpha = clampNumber(opacityPercent, 0, 100) / 100;
  ctx.drawImage(logo.element, x, y, targetWidth, targetHeight);
  ctx.restore();
}

export function computeCornerWatermarkAlphaMultiplier(
  activeStates: ActiveClipRenderState[],
): number {
  let introAlpha = 0;
  for (const state of activeStates) {
    if (state.segment.clip.kind === 'intro_card') {
      introAlpha = Math.max(introAlpha, clampNumber(state.alpha, 0, 1));
    }
  }
  return clampNumber(1 - introAlpha, 0, 1);
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function wrapWordLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): Array<Array<{ word: string; globalIdx: number }>> {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: Array<Array<{ word: string; globalIdx: number }>> = [];
  let current: Array<{ word: string; globalIdx: number }> = [{ word: words[0], globalIdx: 0 }];

  for (let i = 1; i < words.length; i += 1) {
    const candidateText = `${current.map((w) => w.word).join(' ')} ${words[i]}`;
    if (ctx.measureText(candidateText).width <= maxWidth) {
      current.push({ word: words[i], globalIdx: i });
    } else {
      lines.push(current);
      current = [{ word: words[i], globalIdx: i }];
    }
  }
  lines.push(current);
  return lines;
}

export function drawStyledCaptionOverlay(
  ctx: CanvasRenderingContext2D,
  captionInput: string | ActiveCaptionState,
  canvasWidth: number,
  canvasHeight: number,
  style: CaptionStyleConfig,
): void {
  const captionState: ActiveCaptionState =
    typeof captionInput === 'string'
      ? {
          text: captionInput.trim(),
          startSec: 0,
          endSec: 1,
          elapsedSec: 1,
          progress: 1,
          activeWordIndex: 0,
        }
      : captionInput;

  const trimmed = captionState.text.trim();
  if (!trimmed) return;

  const scaleFactor = canvasWidth / 720;
  const fontSize = Math.round(clampNumber(style.fontSizePx, 18, 64) * scaleFactor);
  const lineHeight = Math.round(fontSize * 1.34);
  const maxTextWidth = canvasWidth * 0.84;

  const preset = style.visualPreset || 'clean_dark_pill';
  const animation = style.animationStyle || 'static';
  const usePill = style.highlightPill ?? preset === 'clean_dark_pill';

  ctx.save();
  ctx.font = `800 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textBaseline = 'middle';

  const wordLines = wrapWordLines(ctx, trimmed, maxTextWidth);
  const blockHeight = wordLines.length * lineHeight;
  const padX = Math.round(fontSize * 0.65);
  const padY = Math.round(fontSize * 0.36);

  let centerY = canvasHeight * 0.82;
  if (style.verticalPosition === 'top') {
    centerY = canvasHeight * 0.16 + blockHeight / 2;
  } else if (style.verticalPosition === 'center') {
    centerY = canvasHeight * 0.5;
  } else {
    centerY = canvasHeight * 0.86 - blockHeight / 2;
  }

  // Pop-In animation: subtle ease-out scale + alpha fade over initial 0.18s of cue
  if (animation === 'pop_in') {
    const cueDur = Math.max(0.2, captionState.endSec - captionState.startSec);
    const introDur = Math.min(0.18, cueDur * 0.35);
    const popT = clampNumber(captionState.elapsedSec / introDur, 0, 1);
    const easedPop = 1 - Math.pow(1 - popT, 3);
    const popScale = 0.86 + 0.14 * easedPop;
    ctx.globalAlpha = 0.2 + 0.8 * easedPop;
    ctx.translate(canvasWidth / 2, centerY);
    ctx.scale(popScale, popScale);
    ctx.translate(-canvasWidth / 2, -centerY);
  }

  const startY = centerY - blockHeight / 2 + lineHeight / 2;

  if (usePill) {
    const maxLineWidth = Math.max(
      ...wordLines.map((line) => ctx.measureText(line.map((w) => w.word).join(' ')).width),
    );
    const pillW = Math.min(canvasWidth * 0.92, maxLineWidth + padX * 2);
    const pillH = blockHeight + padY * 2;
    const pillX = (canvasWidth - pillW) / 2;
    const pillY = centerY - pillH / 2;
    const radius = Math.min(18 * scaleFactor, pillH * 0.35);

    ctx.fillStyle = 'rgba(9, 9, 11, 0.80)';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(pillX, pillY, pillW, pillH, radius);
    } else {
      ctx.rect(pillX, pillY, pillW, pillH);
    }
    ctx.fill();
  }

  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.lineWidth = Math.max(3, Math.round(fontSize * (preset === 'bold_yellow_hook' ? 0.17 : 0.14)));
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';

  if (preset === 'minimal_shadow') {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
    ctx.shadowBlur = Math.round(12 * scaleFactor);
    ctx.shadowOffsetY = Math.round(3 * scaleFactor);
  }

  const baseTextColor = style.textColor || '#ffffff';
  const activeWordHighlightColor =
    preset === 'bold_yellow_hook' ? '#fde047' : preset === 'clean_dark_pill' ? '#34d399' : '#fde047';

  if (animation === 'karaoke') {
    const spaceWidth = ctx.measureText(' ').width;
    ctx.textAlign = 'left';

    wordLines.forEach((lineWords, lineIdx) => {
      const y = startY + lineIdx * lineHeight;
      const wordWidths = lineWords.map((item) => ctx.measureText(item.word).width);
      const totalLineW =
        wordWidths.reduce((sum, w) => sum + w, 0) + spaceWidth * Math.max(0, lineWords.length - 1);
      let cursorX = (canvasWidth - totalLineW) / 2;

      lineWords.forEach((item, wIdx) => {
        const w = wordWidths[wIdx];
        const isActive = item.globalIdx === captionState.activeWordIndex;

        if (isActive && preset === 'bold_yellow_hook') {
          ctx.save();
          ctx.shadowColor = 'transparent';
          ctx.fillStyle = '#fde047';
          const boxPadX = Math.round(fontSize * 0.16);
          const boxH = Math.round(fontSize * 1.16);
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(cursorX - boxPadX, y - boxH / 2, w + boxPadX * 2, boxH, 8 * scaleFactor);
          } else {
            ctx.rect(cursorX - boxPadX, y - boxH / 2, w + boxPadX * 2, boxH);
          }
          ctx.fill();
          ctx.restore();

          ctx.fillStyle = '#09090b';
          ctx.fillText(item.word, cursorX, y);
        } else {
          if (!usePill && preset !== 'minimal_shadow') {
            ctx.strokeText(item.word, cursorX, y);
          }
          ctx.fillStyle = isActive ? activeWordHighlightColor : baseTextColor;
          ctx.fillText(item.word, cursorX, y);
        }

        cursorX += w + spaceWidth;
      });
    });
  } else {
    ctx.textAlign = 'center';
    ctx.fillStyle = baseTextColor;
    wordLines.forEach((lineWords, idx) => {
      const y = startY + idx * lineHeight;
      const lineStr = lineWords.map((w) => w.word).join(' ');
      if (!usePill && preset !== 'minimal_shadow') {
        ctx.strokeText(lineStr, canvasWidth / 2, y);
      }
      ctx.fillText(lineStr, canvasWidth / 2, y);
    });
  }

  ctx.restore();
}

export function renderQuickReelFrame(params: {
  ctx: CanvasRenderingContext2D;
  canvasWidth: number;
  canvasHeight: number;
  segments: TimelineSegment[];
  timeSec: number;
  mediaMap: Map<string, CanvasDrawableMedia>;
  blurCache?: Map<string, HTMLCanvasElement>;
  watermarkMedia: CanvasDrawableMedia | null;
  watermarkPosition: WatermarkPosition;
  watermarkOpacity: number;
  watermarkSizePercent: number;
  captionCues: TimedCaptionCue[];
  captionStyle: CaptionStyleConfig;
  visualFilter?: VisualFilterId;
  vignetteEnabled?: boolean;
}): void {
  const {
    ctx,
    canvasWidth,
    canvasHeight,
    segments,
    timeSec,
    mediaMap,
    blurCache,
    watermarkMedia,
    watermarkPosition,
    watermarkOpacity,
    watermarkSizePercent,
    captionCues,
    captionStyle,
    visualFilter = 'normal',
    vignetteEnabled = false,
  } = params;

  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  if (segments.length === 0) {
    ctx.save();
    ctx.fillStyle = '#71717a';
    ctx.font = `600 ${Math.round(canvasWidth * 0.036)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Upload photos or video clips to preview', canvasWidth / 2, canvasHeight / 2);
    ctx.restore();
    return;
  }

  const cssFilter = getVisualFilterCss(visualFilter);
  const activeCaptionState = resolveActiveCaptionState(timeSec, segments, captionCues);
  const hasExternalCaption = Boolean(activeCaptionState);

  const activeStates = resolveActiveClipStatesAtTime(segments, timeSec);
  for (const state of activeStates) {
    const clip = state.segment.clip;
    if (clip.kind === 'intro_card' || clip.kind === 'outro_card') {
      drawVirtualTitleCard(
        ctx,
        clip,
        canvasWidth,
        canvasHeight,
        watermarkMedia,
        state.progress,
        state.alpha,
        state.slideXNorm,
        state.slideYNorm,
        state.transitionScale,
        cssFilter,
      );
      continue;
    }

    if (clip.kind === 'json_scene') {
      renderJsonSceneBridgeFrame({
        ctx,
        width: canvasWidth,
        height: canvasHeight,
        clip,
        localTimeSec: state.localTimeSec,
        progress: state.progress,
        globalTimeSec: timeSec,
        alpha: state.alpha,
        slideXNorm: state.slideXNorm,
        slideYNorm: state.slideYNorm,
        transitionScale: state.transitionScale,
        cssFilter,
        hideInternalCaption: hasExternalCaption,
      });
      continue;
    }

    const media = mediaMap.get(clip.id);
    if (!media) continue;

    if (clip.framingMode === 'fit_blur') {
      drawFitBlurTransformedMedia(
        ctx,
        media,
        clip.id,
        clip.kind === 'image',
        canvasWidth,
        canvasHeight,
        clip.motionPreset,
        state.progress,
        state.alpha,
        state.slideXNorm,
        state.slideYNorm,
        state.transitionScale,
        cssFilter,
        blurCache,
      );
    } else {
      drawCoverTransformedMedia(
        ctx,
        media,
        canvasWidth,
        canvasHeight,
        clip.motionPreset,
        state.progress,
        state.alpha,
        state.slideXNorm,
        state.slideYNorm,
        state.transitionScale,
        cssFilter,
      );
    }
  }

  if (vignetteEnabled) {
    drawVignetteOverlay(ctx, canvasWidth, canvasHeight);
  }

  if (watermarkMedia) {
    const cornerOpacityMult = computeCornerWatermarkAlphaMultiplier(activeStates);
    if (cornerOpacityMult > 0.01) {
      drawWatermarkOverlay(
        ctx,
        watermarkMedia,
        canvasWidth,
        canvasHeight,
        watermarkPosition,
        watermarkOpacity * cornerOpacityMult,
        watermarkSizePercent,
      );
    }
  }

  if (activeCaptionState) {
    drawStyledCaptionOverlay(ctx, activeCaptionState, canvasWidth, canvasHeight, captionStyle);
  }
}
