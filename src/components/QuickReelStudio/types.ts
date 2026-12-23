export type QuickReelAspectRatio = '9:16' | '16:9' | '1:1';
export type QuickReelResolution = '720p' | '1080p';

export type FramingMode = 'cover' | 'fit_blur';

export type MotionPreset =
  | 'none'
  | 'slow_zoom_in'
  | 'slow_zoom_out'
  | 'gentle_pan_left'
  | 'gentle_pan_right';

export type TransitionPreset =
  | 'none'
  | 'crossfade'
  | 'slide_left'
  | 'slide_up'
  | 'zoom_fade';

export type DirectorPresetId = 'balanced_story' | 'fast_reel' | 'calm_info';

export type VisualFilterId =
  | 'normal'
  | 'warm_cinematic'
  | 'crisp_contrast'
  | 'subtle_vintage'
  | 'bw_classic';

export type WatermarkPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export type CaptionVerticalPosition = 'top' | 'center' | 'bottom';
export type CaptionAnimationStyle = 'static' | 'karaoke' | 'pop_in';
export type CaptionVisualPreset = 'bold_yellow_hook' | 'clean_dark_pill' | 'minimal_shadow';

export interface AudioMixConfig {
  voiceoverStartDelaySec: number; // 0.0 to 3.0
  bgmTrimStartSec: number; // 0.0 to music duration
  bgmFadeInEnabled: boolean; // 0.5s
  bgmFadeOutEnabled: boolean; // 1.0s
  bgmDuckingEnabled: boolean; // lowers music ~50% during active voiceover
}

export type ReelClipKind = 'image' | 'video' | 'intro_card' | 'outro_card' | 'json_scene';

export interface JsonSceneClipData {
  blueprintId: string;
  sourceLabel: string;
  sceneIndex: number;
  totalScenesInSource: number;
  shot: Record<string, unknown>;
  primaryBg: string;
  secondaryBg: string;
  accentColor: string;
  metallicAccent: string;
  glowIntensity: number;
  volumetricLayers: number;
  brandName: string;
  brandLanguage: string;
  visualPreset: string;
  narrationText: string;
  captionText: string;
  defaultDurationSec: number;
  thumbnailDataUrl?: string;
}

export interface ReelMediaClip {
  id: string;
  name: string;
  kind: ReelClipKind;
  mimeType: string;
  objectUrl: string;
  nativeDurationSec: number | null;
  durationSec: number;
  framingMode: FramingMode;
  motionPreset: MotionPreset;
  transitionToNext: TransitionPreset;
  caption: string;
  cardTitle?: string;
  cardSubtitle?: string;
  jsonScene?: JsonSceneClipData;
}

export interface ReelAudioTrack {
  name: string;
  mimeType: string;
  objectUrl: string;
  durationSec: number;
}

export interface ReelWatermarkConfig {
  name: string;
  objectUrl: string;
  position: WatermarkPosition;
  opacity: number; // 0 to 100
  sizePercent: number; // 6 to 35 (% of shorter canvas side)
}

export interface TimedCaptionCue {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

export interface CaptionStyleConfig {
  fontSizePx: number;
  textColor: string;
  highlightPill: boolean;
  verticalPosition: CaptionVerticalPosition;
  animationStyle: CaptionAnimationStyle;
  visualPreset: CaptionVisualPreset;
}

export interface TimelineSegment {
  clip: ReelMediaClip;
  index: number;
  startSec: number;
  endSec: number;
  fadeInSec: number;
  fadeOutSec: number;
}

export type ExportQualityPresetId =
  | 'ultra_smooth_1080p60'
  | 'balanced_720p60'
  | 'balanced_hd'
  | 'fast_draft';

export interface ExportQualityPresetConfig {
  id: ExportQualityPresetId;
  label: string;
  shortTag: string;
  description: string;
  resolution: QuickReelResolution;
  fps: 24 | 30 | 60;
  videoBitsPerSecond: number;
  audioBitsPerSecond: number;
  isFallback?: boolean;
}

export interface ExportCapabilityReport {
  mimeType: string;
  extension: 'mp4' | 'webm';
  label: string;
  modeBadge: 'Fast MP4 (Native)' | 'Safe WebM Fallback' | 'Recorder Unavailable';
  isMp4Native: boolean;
  hasWebCodecs: boolean;
  hasMediaRecorder: boolean;
  hasCanvasCaptureStream: boolean;
}

export interface ExportedReelArtifact {
  url: string;
  blob: Blob;
  filename: string;
  mimeType: string;
  formatLabel: string;
  extension: 'mp4' | 'webm';
  sizeBytes: number;
  durationSec: number;
  width: number;
  height: number;
}

export interface QuickReelDraft {
  version?: 2 | 3 | 4 | 5 | 6;
  aspectRatio: QuickReelAspectRatio;
  resolution: QuickReelResolution;
  exportQualityPreset?: ExportQualityPresetId;
  defaultFramingMode: FramingMode;
  defaultTransition: TransitionPreset;
  visualFilter: VisualFilterId;
  vignetteEnabled: boolean;
  voiceoverVolume: number; // 0 to 100
  bgmVolume: number; // 0 to 100
  audioMix?: AudioMixConfig;
  watermarkPosition: WatermarkPosition;
  watermarkOpacity: number;
  watermarkSizePercent: number;
  directorPreset: DirectorPresetId;
  includeIntroCard: boolean;
  introTitleText: string;
  includeOutroCard: boolean;
  outroCtaText: string;
  scriptRawText: string;
  captionInputMode: 'lines' | 'srt';
  captionStyle: CaptionStyleConfig;
  clipTweaks: Array<{
    id?: string;
    name: string;
    kind?: ReelClipKind;
    durationSec: number;
    framingMode?: FramingMode;
    motionPreset: MotionPreset;
    transitionToNext?: TransitionPreset;
    caption: string;
    cardTitle?: string;
    jsonScene?: JsonSceneClipData;
  }>;
}

export type LibrarySceneCategory = 'json_scene' | 'intro_card' | 'outro_card' | 'clip_template';

export interface PersistedReelClipRecord {
  id: string;
  name: string;
  kind: ReelClipKind;
  mimeType: string;
  nativeDurationSec: number | null;
  durationSec: number;
  framingMode: FramingMode;
  motionPreset: MotionPreset;
  transitionToNext: TransitionPreset;
  caption: string;
  cardTitle?: string;
  cardSubtitle?: string;
  jsonScene?: JsonSceneClipData;
  mediaDataUrl?: string;
}

export interface SavedBrandPreset {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  logoDataUrl?: string;
  logoName?: string;
  watermarkPosition: WatermarkPosition;
  watermarkOpacity: number;
  watermarkSizePercent: number;
  captionStyle: CaptionStyleConfig;
  visualFilter: VisualFilterId;
  vignetteEnabled: boolean;
  includeIntroCard: boolean;
  introTitleText: string;
  includeOutroCard: boolean;
  outroCtaText: string;
}

export interface ReusableSceneTemplate {
  id: string;
  name: string;
  category: LibrarySceneCategory;
  createdAt: number;
  updatedAt: number;
  clipTemplate: Omit<PersistedReelClipRecord, 'id'>;
}

export interface SavedReelProject {
  id: string;
  title: string;
  isAutoDraft?: boolean;
  createdAt: number;
  updatedAt: number;
  aspectRatio: QuickReelAspectRatio;
  resolution: QuickReelResolution;
  exportQualityPreset: ExportQualityPresetId;
  fps: 24 | 30 | 60;
  defaultFramingMode: FramingMode;
  defaultTransition: TransitionPreset;
  visualFilter: VisualFilterId;
  vignetteEnabled: boolean;
  directorPreset: DirectorPresetId;
  includeIntroCard: boolean;
  introTitleText: string;
  includeOutroCard: boolean;
  outroCtaText: string;
  voiceoverVolume: number;
  bgmVolume: number;
  audioMix: AudioMixConfig;
  watermarkPosition: WatermarkPosition;
  watermarkOpacity: number;
  watermarkSizePercent: number;
  logoDataUrl?: string;
  logoName?: string;
  scriptRawText: string;
  captionStyle: CaptionStyleConfig;
  clips: PersistedReelClipRecord[];
  voiceoverName?: string;
  bgmName?: string;
}

export interface StorageUsageSummary {
  available: boolean;
  usingFallbackMemory: boolean;
  estimatedBytes: number;
  projectCount: number;
  brandPresetCount: number;
  reusableSceneCount: number;
  noticeMessage?: string;
}

export type ConnectedAiProviderId =
  | 'gemini'
  | 'openrouter'
  | 'groq'
  | 'nvidia'
  | 'pollinations'
  | 'huggingface'
  | 'custom';

export interface ConnectedAiKeySummary {
  id: string;
  label: string;
  provider: ConnectedAiProviderId;
  apiKey: string;
  model: string;
  customEndpoint?: string;
  priority: number;
}

export interface AiDirectorStatus {
  ready: boolean;
  primaryKey: ConnectedAiKeySummary | null;
  connectedKeys: ConnectedAiKeySummary[];
  badgeLabel: 'AI Ready (Connected Key)' | 'Zero-API Mode (Manual / Auto-EDL Active)';
  providerSummary: string;
}

export interface AiReelPlanClipSuggestion {
  clipIndex: number;
  motionPreset: MotionPreset;
  caption: string;
}

export interface AiReelPlanResult {
  hookTitle: string;
  captionLines: string[];
  clipSuggestions: AiReelPlanClipSuggestion[];
  outroCtaText: string;
}

export interface AiCaptionGenerationResult {
  ok: boolean;
  srtOrLinesText: string;
  lineCount: number;
  providerLabel?: string;
  fallbackUsed: boolean;
  noticeMessage?: string;
}

export interface AiHookSuggestionsResult {
  hooks: string[];
  shortsTitle: string;
  hashtags: string[];
  providerLabel?: string;
}


