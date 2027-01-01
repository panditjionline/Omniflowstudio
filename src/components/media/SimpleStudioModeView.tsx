import { ChangeEvent, ReactNode, useMemo, useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Download,
  FolderUp,
  Image as ImageIcon,
  Loader2,
  Play,
  Share2,
  Sparkles,
  Square,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  BRAND_PLACEMENT_OPTIONS,
  BrandPlacementMode,
  CREATOR_VISUAL_PRESETS,
  CreatorBrandProfile,
  VisualPresetId,
} from '../../data/creatorPresets';
import {
  BrowserExportFps,
  BrowserExportResolution,
  BrowserMemoryGuardInfo,
} from '../../services/browserNativeMp4Engine';
import { OmniFlowSmartPresetFile } from '../../services/cinemaStyleStore';
import { looksLikeMultiSentenceVerbatimScript } from '../../services/customShotRendererEngine';
import type { ProBlueprintCompilerConfig } from '../../services/localScriptBlueprintCompiler';
import { BlueprintRenderMode, BlueprintShotSpec, RenderAspectRatio } from '../../services/mp4DirectorService';
import { FreeHindiVoiceId } from '../../services/ttsService';
import { CinemaStyleBar } from './CinemaStyleBar';
import { CustomAssetVaultCard } from './CustomAssetVaultCard';
import { ActiveStyleOnlyBadgeInfo, StudioPresetBar } from './StudioPresetBar';
import { UnifiedExportSettingsBar } from './UnifiedExportSettingsBar';
import type { UniversalFileImporterBarProps } from './UniversalFileImporterBar';

function formatAudioDurationMMSS(sec: number | null | undefined): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.max(1, Math.round(sec));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export type SimplePipelinePhase = 'idle' | 'script' | 'voice' | 'render' | 'done' | 'error';

export interface SimplePipelineProgress {
  phase: SimplePipelinePhase;
  percent: number;
  message: string;
  error?: string | null;
}

interface SimpleStudioModeViewProps {
  topicInput: string;
  onChangeTopic: (val: string) => void;
  brandName: string;
  onChangeBrandName: (val: string) => void;
  brandLogoUrl: string;
  onUploadBrandLogo: (e: ChangeEvent<HTMLInputElement>) => void;
  onClearBrandLogo: () => void;
  logoWarning?: string | null;
  footerHandle: string;
  onChangeFooterHandle: (val: string) => void;
  brandPlacementMode: BrandPlacementMode;
  onChangeBrandPlacementMode: (mode: BrandPlacementMode) => void;
  customBrandShots: string;
  onChangeCustomBrandShots: (val: string) => void;
  preserveBrandOnImport?: boolean;
  onTogglePreserveBrandOnImport?: (next: boolean) => void;
  selectedVoiceId: FreeHindiVoiceId;
  onSelectVoice: (voiceId: FreeHindiVoiceId) => void;
  isUploadAudioActive: boolean;
  uploadedAudioFileName: string | null;
  uploadedAudioDurationSec: number | null;
  uploadedAudioPlaying: boolean;
  uploadedAudioError?: string | null;
  onSelectUploadAudioFile: (file: File) => void;
  onActivateUploadAudioMode: () => void;
  onTogglePreviewUploadedAudio: () => void;
  onClearUploadedAudio: () => void;
  sampleVoiceLoadingId: FreeHindiVoiceId | null;
  sampleVoicePlayingId: FreeHindiVoiceId | null;
  onPreviewVoiceSample: (voiceId: FreeHindiVoiceId) => void;
  visualPreset: VisualPresetId;
  onSelectVisualPreset: (preset: VisualPresetId) => void;
  rich2dSceneEngineEnabled: boolean;
  onToggleRich2dSceneEngine: (enabled: boolean) => void;
  volumetricRenderMode: BlueprintRenderMode;
  onToggleVolumetricRenderMode: (enabled: boolean) => void;
  activeStyleId: string;
  isStyleLocked: boolean;
  onSelectStyle: (styleId: string) => void;
  onToggleLockStyle: () => void;
  onApplyPresetFile: (
    preset: OmniFlowSmartPresetFile,
    options?: { mode?: 'full' | 'style_only' },
  ) => void;
  onBuildSavePreset: (options?: { includeShots?: boolean }) => OmniFlowSmartPresetFile;
  activeStyleOnlyBadge?: ActiveStyleOnlyBadgeInfo | null;
  onClearStyleOnlyBadge?: () => void;
  pipeline: SimplePipelineProgress;
  onGenerateOneMinuteVideo: () => void;
  onCancelGeneration: () => void;
  videoUrl: string | null;
  videoBlob?: Blob | null;
  videoFileName: string;
  aspectRatio: RenderAspectRatio;
  onChangeAspectRatio: (ratio: RenderAspectRatio) => void;
  aspectRatioLocked?: boolean;
  onToggleAspectRatioLock?: () => void;
  detectedJsonAspectRatio?: RenderAspectRatio | null;
  resolution: BrowserExportResolution;
  onChangeResolution: (res: BrowserExportResolution) => void;
  fps: BrowserExportFps;
  onChangeFps: (fps: BrowserExportFps) => void;
  styleRethemeNotice?: string | null;
  aiEditPrompt?: string;
  onChangeAiEditPrompt?: (val: string) => void;
  aiEditBusy?: boolean;
  aiEditNotice?: string | null;
  aiEditError?: string | null;
  onApplyAiEdit?: () => void;
  onReExportWithPreservedVoice?: () => void;
  canQuickReExport?: boolean;
  shotCount?: number;
  lockedBlueprintMeta?: {
    presetName: string;
    shotCount: number;
    lockedTopic: string;
  } | null;
  onUnlockBlueprint?: () => void;
  onDownloadCoverPng?: () => void;
  exportingCoverPng?: boolean;
  activeBlueprintShots?: BlueprintShotSpec[];
  activeShotIndex?: number;
  lockedEditShotIndex?: number | null;
  onToggleEditCurrentScene?: () => void;
  canUndoJson?: boolean;
  undoCount?: number;
  onUndoJson?: () => void;
  jsonHealthSummary?: ReactNode;
  memoryGuard?: BrowserMemoryGuardInfo;
  onImportVisualAsset?: UniversalFileImporterBarProps['onImportVisualAsset'];
  brand?: CreatorBrandProfile;
  compilerConfig?: Partial<ProBlueprintCompilerConfig>;
  starterPreviewNode?: ReactNode;
  rigPickerSlot?: ReactNode;
  activeBlueprint?: unknown;
  onImportBundleBlueprint?: (blueprint: unknown) => void;
}

const STARTER_CHIPS: Array<{
  label: string;
  topic: string;
  suggestedStyleId: string;
}> = [
  {
    label: '✨ Vedic / Astrology',
    topic: 'सुबह सूर्य को जल चढ़ाने और शनि देव के 3 अद्भुत वैदिक नियम',
    suggestedStyleId: 'vedic_temple_gold',
  },
  {
    label: '🔥 Motivation Story',
    topic: 'रोज़ 1% बेहतर बनने की कहानी जो साधारण इंसान को सफल बनाती है',
    suggestedStyleId: 'high_impact_myth',
  },
  {
    label: '📈 Finance Tip',
    topic: 'कम कमाई से भी लंबी दौलत बनाने के 3 स्मार्ट नियम',
    suggestedStyleId: 'luxury_finance',
  },
  {
    label: '🧠 Amazing Facts',
    topic: 'इंसानी दिमाग और समय से जुड़े 3 चौंकाने वाले वैज्ञानिक रहस्य',
    suggestedStyleId: 'modern_doc_3d',
  },
];

const SIMPLE_VOICE_OPTIONS: Array<{
  id: FreeHindiVoiceId;
  label: string;
  desc: string;
}> = [
  {
    id: 'hi_madhur_male',
    label: '🎙️ Male (Madhur)',
    desc: 'Deep natural male Hindi voice',
  },
  {
    id: 'hi_acharya_deep',
    label: '🎙️ Acharya (Calm Male)',
    desc: 'Serene devotional & Jyotish male voice',
  },
  {
    id: 'hi_vikram_impact',
    label: '🎙️ Vikram (Crisp Male)',
    desc: 'Punchy high-retention male hook voice',
  },
  {
    id: 'hi_swara_natural',
    label: '🎙️ Female (Swara)',
    desc: 'Warm natural female Hindi voice',
  },
  {
    id: 'hi_dialogue_swara_madhur',
    label: '🎭 Dialogue (Both)',
    desc: 'Swara & Madhur natural conversation',
  },
  {
    id: 'en_neerja_india',
    label: '🌐 English (Neerja)',
    desc: 'Clear natural Indian English voice',
  },
  {
    id: 'mr_marathi',
    label: '🗣️ Marathi (Aarohi)',
    desc: 'Natural Marathi neural narration',
  },
  {
    id: 'gu_gujarati',
    label: '🗣️ Gujarati (Dhwani)',
    desc: 'Natural Gujarati neural narration',
  },
  {
    id: 'bn_bengali',
    label: '🗣️ Bengali (Tanishaa)',
    desc: 'Natural Bengali neural narration',
  },
  {
    id: 'en_prabhat_male',
    label: '🌐 English Male (Prabhat)',
    desc: 'Clear natural Indian English male voice',
  },
  {
    id: 'mr_manohar_male',
    label: '🗣️ Marathi Male (Manohar)',
    desc: 'Natural Marathi male neural narration',
  },
  {
    id: 'gu_niranjan_male',
    label: '🗣️ Gujarati Male (Niranjan)',
    desc: 'Natural Gujarati male neural narration',
  },
  {
    id: 'bn_bashkar_male',
    label: '🗣️ Bengali Male (Bashkar)',
    desc: 'Natural Bengali male neural narration',
  },
];

export function SimpleStudioModeView({
  topicInput,
  onChangeTopic,
  brandName,
  onChangeBrandName,
  brandLogoUrl,
  onUploadBrandLogo,
  onClearBrandLogo,
  logoWarning = null,
  footerHandle,
  onChangeFooterHandle,
  brandPlacementMode,
  onChangeBrandPlacementMode,
  customBrandShots,
  onChangeCustomBrandShots,
  preserveBrandOnImport = false,
  onTogglePreserveBrandOnImport,
  selectedVoiceId,
  onSelectVoice,
  isUploadAudioActive,
  uploadedAudioFileName,
  uploadedAudioDurationSec,
  uploadedAudioPlaying,
  uploadedAudioError,
  onSelectUploadAudioFile,
  onActivateUploadAudioMode,
  onTogglePreviewUploadedAudio,
  onClearUploadedAudio,
  sampleVoiceLoadingId,
  sampleVoicePlayingId,
  onPreviewVoiceSample,
  visualPreset,
  onSelectVisualPreset,
  rich2dSceneEngineEnabled,
  onToggleRich2dSceneEngine,
  volumetricRenderMode,
  onToggleVolumetricRenderMode,
  activeStyleId,
  isStyleLocked,
  onSelectStyle,
  onToggleLockStyle,
  onApplyPresetFile,
  onBuildSavePreset,
  activeStyleOnlyBadge = null,
  onClearStyleOnlyBadge,
  pipeline,
  onGenerateOneMinuteVideo,
  onCancelGeneration,
  videoUrl,
  videoBlob = null,
  videoFileName,
  aspectRatio,
  onChangeAspectRatio,
  aspectRatioLocked = false,
  onToggleAspectRatioLock,
  detectedJsonAspectRatio = null,
  resolution,
  onChangeResolution,
  fps,
  onChangeFps,
  styleRethemeNotice,
  aiEditPrompt = '',
  onChangeAiEditPrompt,
  aiEditBusy = false,
  aiEditNotice = null,
  aiEditError = null,
  onApplyAiEdit,
  onReExportWithPreservedVoice,
  canQuickReExport = false,
  shotCount = 0,
  lockedBlueprintMeta = null,
  onUnlockBlueprint,
  onDownloadCoverPng,
  exportingCoverPng = false,
  activeBlueprintShots,
  activeShotIndex = 0,
  lockedEditShotIndex = null,
  onToggleEditCurrentScene,
  canUndoJson = false,
  undoCount = 0,
  onUndoJson,
  jsonHealthSummary = null,
  memoryGuard,
  onImportVisualAsset,
  brand,
  compilerConfig,
  starterPreviewNode,
  rigPickerSlot,
  activeBlueprint,
  onImportBundleBlueprint,
}: SimpleStudioModeViewProps) {
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const isVerbatimMode =
    !lockedBlueprintMeta &&
    (isUploadAudioActive || looksLikeMultiSentenceVerbatimScript(topicInput));

  const canShareVideoFile = useMemo(() => {
    if (!videoBlob || typeof navigator === 'undefined' || typeof File === 'undefined') {
      return false;
    }
    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
      return false;
    }
    try {
      const f = new File([videoBlob], videoFileName || 'omniflow-video.mp4', {
        type: videoBlob.type || 'video/mp4',
      });
      return navigator.canShare({ files: [f] });
    } catch {
      return false;
    }
  }, [videoBlob, videoFileName]);

  const handleShareVideo = async () => {
    if (!videoBlob || typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      return;
    }
    try {
      const file = new File([videoBlob], videoFileName || 'omniflow-video.mp4', {
        type: videoBlob.type || 'video/mp4',
      });
      await navigator.share({ files: [file], title: brandName || 'OmniFlow Video' });
    } catch {
      // user dismissed share sheet
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      onSelectUploadAudioFile(file);
    }
  };

  const isBusy =
    pipeline.phase === 'script' || pipeline.phase === 'voice' || pipeline.phase === 'render';

  const activeStepIndex =
    pipeline.phase === 'script'
      ? 1
      : pipeline.phase === 'voice'
        ? 2
        : pipeline.phase === 'render'
          ? 3
          : pipeline.phase === 'done'
            ? 4
            : 0;

  return (
    <div className="space-y-5">
      {/* Smart Preset Bar (Download / Save My JSON · Upload · Style-Only JSON + Universal File Importer) */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
        <StudioPresetBar
          onApplyPresetFile={onApplyPresetFile}
          onBuildSavePreset={onBuildSavePreset}
          activeStyleOnlyBadge={activeStyleOnlyBadge}
          onClearStyleOnlyBadge={onClearStyleOnlyBadge}
          onImportVisualAsset={onImportVisualAsset}
          brand={brand}
          aspectRatio={aspectRatio}
          compilerConfig={compilerConfig}
        />
      </div>

      {/* Main Responsive 2-Column Layout on Desktop, Clean Vertical Stack on Mobile */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left: 3-Step Creator Flow */}
        <div className="space-y-5 lg:col-span-7">
          {/* Step 1: Topic Input + 4 One-Tap Starter Chips */}
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/75 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">1. What is your video about?</h3>
              <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[10.5px] text-zinc-400">
                {resolution} · {fps}fps · {aspectRatio}
              </span>
            </div>

            <textarea
              rows={isVerbatimMode ? 5 : 3}
              value={topicInput}
              onChange={(e) => onChangeTopic(e.target.value)}
              placeholder="Write a video topic OR paste your exact script verbatim (Hindi, English, Hinglish — synced automatically with your audio)..."
              className="mt-3 w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3.5 text-sm leading-relaxed text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
            />
            {isVerbatimMode && topicInput.trim().length > 0 && (
              <p className="mt-1.5 text-[11px] font-medium text-emerald-300">
                Verbatim Script Mode active — your exact script lines will be split into shots &amp; matched to 60fps scenes without rewriting.
              </p>
            )}

            {lockedBlueprintMeta && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/12 px-3 py-2 text-xs text-emerald-100">
                <div className="min-w-0 flex-1">
                  <span className="font-semibold text-emerald-200">
                    Master Blueprint JSON Locked:
                  </span>{' '}
                  <span>
                    &ldquo;{lockedBlueprintMeta.presetName}&rdquo; ({lockedBlueprintMeta.shotCount}{' '}
                    exact shot{lockedBlueprintMeta.shotCount > 1 ? 's' : ''}) — press Generate Video
                    to render your uploaded shots verbatim with 2D characters &amp; props.
                  </span>
                </div>
                {onUnlockBlueprint && (
                  <button
                    type="button"
                    onClick={onUnlockBlueprint}
                    className="shrink-0 rounded-lg border border-emerald-400/40 bg-zinc-950/70 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-zinc-900"
                  >
                    Unlock / New Topic
                  </button>
                )}
              </div>
            )}

            {jsonHealthSummary && <div className="mt-3">{jsonHealthSummary}</div>}

            <div className="mt-3 flex flex-wrap gap-2">
              {STARTER_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => {
                    onUnlockBlueprint?.();
                    onChangeTopic(chip.topic);
                    if (!isStyleLocked && activeStyleId === 'auto_match') {
                      onSelectStyle(chip.suggestedStyleId);
                    }
                  }}
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-zinc-800 bg-zinc-950/90 px-3.5 text-xs font-medium text-zinc-200 whitespace-nowrap transition-colors hover:border-amber-400/50 hover:bg-zinc-800 hover:text-white"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Unified Shared Brand Kit (Synced across Simple Mode, Pro Mode & v5 JSON) */}
            <div className="mt-4 space-y-3 border-t border-zinc-800/80 pt-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-200">
                  Brand Kit &amp; Dynamic Script-Aware Placement
                </span>
                <span className="text-[10.5px] text-zinc-500">
                  Synced with Pro Mode &amp; v5 JSON
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Channel / Brand Name
                  </label>
                  <input
                    type="text"
                    value={brandName}
                    onChange={(e) => onChangeBrandName(e.target.value)}
                    placeholder="Your Channel or Brand Name"
                    className="mt-1.5 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Footer Handle / Website Link{' '}
                    <span className="font-normal text-zinc-500">(blank to hide)</span>
                  </label>
                  <input
                    type="text"
                    value={footerHandle}
                    onChange={(e) => onChangeFooterHandle(e.target.value)}
                    placeholder="www.yourwebsite.com or @handle"
                    className="mt-1.5 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* Brand Logo Uploader (PNG / JPG / WebP) */}
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Brand Logo{' '}
                    <span className="font-normal text-zinc-500">(PNG / JPG / WebP)</span>
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    {brandLogoUrl.trim() ? (
                      <img
                        src={brandLogoUrl.trim()}
                        alt="Brand logo preview"
                        className="h-10 w-10 shrink-0 rounded-full border border-emerald-500/45 bg-zinc-950 object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-dashed border-zinc-700 bg-zinc-950 text-zinc-500">
                        <ImageIcon className="h-4 w-4" />
                      </div>
                    )}
                    <label className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-emerald-500/50 hover:bg-zinc-800">
                      <Upload className="h-3.5 w-3.5 text-emerald-400" />
                      <span>{brandLogoUrl.trim() ? 'Change Logo' : 'Upload Brand Logo'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={onUploadBrandLogo}
                        className="hidden"
                      />
                    </label>
                    {brandLogoUrl.trim() && (
                      <button
                        type="button"
                        onClick={onClearBrandLogo}
                        title="Remove Brand Logo"
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-950 text-zinc-400 transition-colors hover:border-rose-500/50 hover:text-rose-300"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  {logoWarning && (
                    <p className="mt-1 text-[10.5px] text-amber-300">{logoWarning}</p>
                  )}
                </div>

                {/* Dynamic Script-Aware Brand Placement Selector */}
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Brand Placement Mode
                  </label>
                  <select
                    value={brandPlacementMode}
                    onChange={(e) =>
                      onChangeBrandPlacementMode(e.target.value as BrandPlacementMode)
                    }
                    className="mt-1.5 min-h-[40px] w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  >
                    {BRAND_PLACEMENT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10.5px] leading-snug text-zinc-400">
                    {BRAND_PLACEMENT_OPTIONS.find((o) => o.id === brandPlacementMode)?.hint}
                  </p>
                </div>
              </div>

              {brandPlacementMode === 'custom_shot_placement' && (
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Show Brand on Shot Numbers{' '}
                    <span className="font-normal text-zinc-500">(e.g. 1, 4, last)</span>
                  </label>
                  <input
                    type="text"
                    value={customBrandShots}
                    onChange={(e) => onChangeCustomBrandShots(e.target.value)}
                    placeholder="1, last"
                    className="mt-1.5 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              )}
              {onTogglePreserveBrandOnImport && (
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-[11px] text-zinc-300">
                  <input
                    type="checkbox"
                    checked={preserveBrandOnImport}
                    onChange={(e) => onTogglePreserveBrandOnImport(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-zinc-600 bg-zinc-900 text-emerald-500 focus:ring-emerald-500"
                  />
                  <span>
                    Keep my Channel Brand &amp; Footer Handle when importing JSON blueprints that omit them
                  </span>
                </label>
              )}
            </div>
          </section>

          {/* Step 2: 3 Large Voice Buttons + Visual Style Selector */}
          <section className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/75 p-4 sm:p-5">
            <div>
              <h3 className="text-sm font-semibold text-white">2. Choose Voice &amp; Visual Style</h3>
              <p className="mt-0.5 text-xs text-zinc-400">
                Tap a voice to select it, hear a sample, or upload your own .mp3 / .wav voiceover.
              </p>

              <input
                ref={audioFileInputRef}
                type="file"
                accept="audio/*"
                onChange={handleFileChange}
                className="hidden"
              />

              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {SIMPLE_VOICE_OPTIONS.map((v) => {
                  const active = !isUploadAudioActive && selectedVoiceId === v.id;
                  const loading = sampleVoiceLoadingId === v.id;
                  const playing = sampleVoicePlayingId === v.id;
                  return (
                    <div
                      key={v.id}
                      onClick={() => onSelectVoice(v.id)}
                      className={`flex min-h-[96px] cursor-pointer flex-col justify-between gap-2 rounded-xl border p-3 transition-all ${
                        active
                          ? 'border-emerald-400/75 bg-emerald-500/12 shadow-sm'
                          : 'border-zinc-800 bg-zinc-950/85 hover:border-zinc-700'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-semibold text-white">{v.label}</div>
                        <div className="mt-0.5 text-[11px] text-zinc-400">{v.desc}</div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPreviewVoiceSample(v.id);
                        }}
                        className={`inline-flex min-h-[32px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                          playing
                            ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-emerald-500/40'
                        }`}
                      >
                        {loading ? (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin" />
                            <span>Loading...</span>
                          </>
                        ) : playing ? (
                          <>
                            <Square className="h-3 w-3 fill-current" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3 fill-current" />
                            <span>Hear Sample</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}

                {/* 4th Voice Card: My Audio File (.mp3 / .wav) */}
                <div
                  onClick={() => {
                    if (uploadedAudioFileName) {
                      onActivateUploadAudioMode();
                    } else {
                      audioFileInputRef.current?.click();
                    }
                  }}
                  className={`flex min-h-[96px] cursor-pointer flex-col justify-between gap-2 rounded-xl border p-3 transition-all ${
                    isUploadAudioActive
                      ? 'border-emerald-400/75 bg-emerald-500/12 shadow-sm'
                      : 'border-zinc-800 bg-zinc-950/85 hover:border-zinc-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-white">📁 Upload My Audio</div>
                      {uploadedAudioFileName && (
                        <span className="shrink-0 rounded-md bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-200">
                          {formatAudioDurationMMSS(uploadedAudioDurationSec)}
                        </span>
                      )}
                    </div>
                    {uploadedAudioFileName ? (
                      <div
                        className="mt-0.5 truncate text-[11px] font-medium text-emerald-300"
                        title={uploadedAudioFileName}
                      >
                        {uploadedAudioFileName}
                      </div>
                    ) : (
                      <div className="mt-0.5 text-[11px] text-zinc-400">
                        My Audio File (.mp3 / .wav)
                      </div>
                    )}
                  </div>

                  {uploadedAudioFileName ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTogglePreviewUploadedAudio();
                        }}
                        className={`inline-flex min-h-[32px] flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 text-[11px] font-semibold transition-colors ${
                          uploadedAudioPlaying
                            ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-emerald-500/40'
                        }`}
                      >
                        {uploadedAudioPlaying ? (
                          <>
                            <Square className="h-3 w-3 fill-current" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3 fill-current" />
                            <span>Preview Audio</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          audioFileInputRef.current?.click();
                        }}
                        title="Change audio file"
                        className="inline-flex min-h-[32px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-[11px] font-medium text-zinc-300 hover:border-zinc-600 hover:text-white"
                      >
                        <FolderUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onClearUploadedAudio();
                        }}
                        title="Clear uploaded audio"
                        className="inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/20"
                      >
                        <X className="h-3 w-3" />
                        <span>Clear</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        audioFileInputRef.current?.click();
                      }}
                      className="inline-flex min-h-[32px] items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-[11px] font-semibold text-zinc-200 transition-colors hover:border-emerald-500/40"
                    >
                      <FolderUp className="h-3.5 w-3.5" />
                      <span>Choose .mp3 / .wav</span>
                    </button>
                  )}
                </div>
              </div>

              {uploadedAudioError && (
                <p className="mt-2 text-xs font-medium text-rose-300">{uploadedAudioError}</p>
              )}
            </div>

            <div className="space-y-4 border-t border-zinc-800/90 pt-4">
              {/* Rich 2D/2.5D Scene Engine ON/OFF Switch (synced with Pro Mode & Style JSON) */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/85 p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-white">
                      Rich 2D/2.5D Scene &amp; Caption Engine
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                        rich2dSceneEngineEnabled
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {rich2dSceneEngineEnabled ? 'ON' : 'OFF · Legacy 2D'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                    {rich2dSceneEngineEnabled
                      ? 'Active: 7 visual styles, script-driven 2D/2.5D cards, custom directives, series kickers, and full-phrase audio-synced captions.'
                      : 'Standard 2D fallback: classic motion backdrop/emblem visuals with concise captions. Export and project history work normally.'}
                  </p>
                </div>
                <div className="inline-flex shrink-0 items-center rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-[11px]">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onToggleRich2dSceneEngine(true)}
                    className={`min-h-[32px] rounded-md px-3 font-semibold transition-colors disabled:opacity-50 ${
                      rich2dSceneEngineEnabled
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    ON
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onToggleRich2dSceneEngine(false)}
                    className={`min-h-[32px] rounded-md px-3 font-semibold transition-colors disabled:opacity-50 ${
                      !rich2dSceneEngineEnabled
                        ? 'bg-zinc-700 text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    OFF
                  </button>
                </div>
              </div>

              {/* Optional Procedural Volumetric 3D-Look Switch (default OFF for backwards compatibility) */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/85 p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-white">
                      Volumetric 3D-Look
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                        volumetricRenderMode === 'volumetric_25d'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {volumetricRenderMode === 'volumetric_25d' ? 'ON · 2.5D Depth' : 'OFF · Classic 2D'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                    {volumetricRenderMode === 'volumetric_25d'
                      ? 'Active for character & faceless shots: directional rim light, 3-stop volume shading, contact shadows & 2.5D prop depth.'
                      : 'Classic flat 2D rendering. Switch ON anytime for 2.5D directional rim lighting & depth on both faceless and character scenes.'}
                  </p>
                </div>
                <div className="inline-flex shrink-0 items-center rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-[11px]">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onToggleVolumetricRenderMode(true)}
                    className={`min-h-[32px] rounded-md px-3 font-semibold transition-colors disabled:opacity-50 ${
                      volumetricRenderMode === 'volumetric_25d'
                        ? 'bg-amber-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    ON
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onToggleVolumetricRenderMode(false)}
                    className={`min-h-[32px] rounded-md px-3 font-semibold transition-colors disabled:opacity-50 ${
                      volumetricRenderMode !== 'volumetric_25d'
                        ? 'bg-zinc-700 text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    OFF
                  </button>
                </div>
              </div>

              {/* All 7 Visual Theme Presets (synced with Pro Mode & Auto-Match) */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">
                      Visual Theme Preset (All 7 Styles)
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      Each preset uses its own 2D card framing, palette, and motion style — synced with Pro Mode.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectStyle('auto_match')}
                    className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                      activeStyleId === 'auto_match'
                        ? 'border-amber-400/70 bg-amber-500/20 text-amber-100'
                        : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-white'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Auto-Match Script</span>
                  </button>
                </div>

                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {CREATOR_VISUAL_PRESETS.map((preset) => {
                    const isAutoMatch = activeStyleId === 'auto_match';
                    const isCustomCreatedStyle = activeStyleId.startsWith('custom_');
                    const isSelected = !isAutoMatch && !isCustomCreatedStyle && visualPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectVisualPreset(preset.id)}
                        className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition-all ${
                          isSelected
                            ? 'border-emerald-400/75 bg-emerald-500/12 shadow-sm'
                            : 'border-zinc-800 bg-zinc-950/80 hover:border-zinc-700'
                        }`}
                      >
                        <span
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border border-white/25"
                          style={{ backgroundColor: preset.accentHex }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="truncate text-xs font-semibold text-white">
                              {preset.name}
                            </span>
                            <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[9.5px] font-medium text-zinc-300">
                              {preset.badge}
                            </span>
                          </div>
                          <p className="mt-0.5 line-clamp-1 text-[10.5px] text-zinc-400">
                            {preset.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {visualPreset === 'custom_topic' && activeStyleId !== 'auto_match' && (
                  <div className="mt-2.5 rounded-xl border border-teal-500/35 bg-teal-500/10 p-2.5 text-[11px] leading-relaxed text-teal-100">
                    <span className="font-semibold text-teal-200">Custom Mode Active:</span> Add optional shot directives inside your script or BYOK JSON like{' '}
                    <code className="rounded bg-black/40 px-1 py-0.5 text-[10px]">[card: myth]</code>,{' '}
                    <code className="rounded bg-black/40 px-1 py-0.5 text-[10px]">[badge: सावधान]</code>,{' '}
                    <code className="rounded bg-black/40 px-1 py-0.5 text-[10px]">[points: A | B | C]</code>, or{' '}
                    <code className="rounded bg-black/40 px-1 py-0.5 text-[10px]">[motion: slide_left]</code>{' '}
                    — unrecognized or API fallback names automatically select the best 2D card layout.
                  </div>
                )}
              </div>

              <div className="space-y-3 border-t border-zinc-800/70 pt-3">
                <CustomAssetVaultCard
                  activeBlueprint={activeBlueprint}
                  onImportBundleBlueprint={onImportBundleBlueprint}
                />
                {rigPickerSlot}
              </div>

              <div className="border-t border-zinc-800/70 pt-3">
                <CinemaStyleBar
                  activeStyleId={activeStyleId}
                  isStyleLocked={isStyleLocked}
                  onSelectStyle={onSelectStyle}
                  onToggleLockStyle={onToggleLockStyle}
                  onApplyPresetFile={onApplyPresetFile}
                  activeBlueprintShots={activeBlueprintShots}
                  aspectRatio={aspectRatio}
                  brandName={brandName}
                  renderMode={volumetricRenderMode}
                  compact={true}
                  customOnly={true}
                />
                {styleRethemeNotice && (
                  <p className="mt-2 text-xs font-medium text-emerald-300">{styleRethemeNotice}</p>
                )}
              </div>
            </div>
          </section>

          {/* Step 3: Pre-Generate Export Selectors + Primary Generate Action */}
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/75 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">3. Export Settings &amp; Create Video</h3>
              <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-300">
                {resolution} · {fps}fps · {aspectRatio}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              Choose your output quality, frame rate, and format before generating your MP4.
            </p>

            {/* Unified Pre-Generate Selectors: Aspect Ratio + Lock, Resolution (1080p/720p/480p), FPS (24/30/60) */}
            <UnifiedExportSettingsBar
              variant="simple"
              aspectRatio={aspectRatio}
              onChangeAspectRatio={onChangeAspectRatio}
              aspectRatioLocked={aspectRatioLocked}
              onToggleAspectRatioLock={onToggleAspectRatioLock}
              hasLoadedBlueprint={Boolean(lockedBlueprintMeta || (activeBlueprintShots && activeBlueprintShots.length > 0))}
              detectedJsonAspectRatio={detectedJsonAspectRatio}
              resolution={resolution}
              onChangeResolution={onChangeResolution}
              fps={fps}
              onChangeFps={onChangeFps}
              disabled={isBusy}
            />

            {memoryGuard && (memoryGuard.memoryGuardActive || memoryGuard.resolutionFallbackApplied || memoryGuard.fpsFallbackApplied) && (
              <div
                data-testid="simple-memory-guard-advisory"
                className="mt-3 flex items-start gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-[11.5px] text-amber-100"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <span>{memoryGuard.advisory}</span>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isBusy}
                onClick={onGenerateOneMinuteVideo}
                className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 text-sm font-bold text-zinc-950 shadow-lg shadow-emerald-500/15 transition-all hover:bg-emerald-400 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isBusy ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span>Creating Your Video...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-5 w-5" />
                    <span>
                      {isUploadAudioActive && uploadedAudioFileName
                        ? `✨ Generate Synced Video (${formatAudioDurationMMSS(uploadedAudioDurationSec)} · ${resolution} ${fps}fps · ${aspectRatio})`
                        : `✨ Generate ${resolution} ${fps}fps Video (${aspectRatio})`}
                    </span>
                  </>
                )}
              </button>

              {isBusy && (
                <button
                  type="button"
                  onClick={onCancelGeneration}
                  className="inline-flex min-h-[52px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/10 px-4 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop</span>
                </button>
              )}
            </div>

            {/* Reassuring 3-Step Visual Progress Bar */}
            {isBusy && (
              <div className="mt-4 space-y-3 rounded-xl border border-emerald-500/25 bg-zinc-950/90 p-4">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {[
                    { idx: 1, label: '1. Writing Script...' },
                    { idx: 2, label: '2. Creating Voice & Music...' },
                    { idx: 3, label: '3. Rendering Cinema Animations...' },
                  ].map((step) => {
                    const done = activeStepIndex > step.idx;
                    const current = activeStepIndex === step.idx;
                    return (
                      <div
                        key={step.idx}
                        className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                          done
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                            : current
                              ? 'border-amber-400/50 bg-amber-500/15 text-amber-100'
                              : 'border-zinc-800 bg-zinc-900/70 text-zinc-500'
                        }`}
                      >
                        {done ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                        ) : current ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-300" />
                        ) : (
                          <span className="h-4 w-4 shrink-0 rounded-full border border-zinc-700" />
                        )}
                        <span className="truncate">{step.label}</span>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-zinc-300">
                    <span>{pipeline.message || 'Working on your video...'}</span>
                    <span className="font-mono font-semibold tabular-nums text-emerald-300">
                      {Math.max(4, Math.min(100, Math.round(pipeline.percent)))}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-emerald-400 transition-all duration-200"
                      style={{ width: `${Math.max(4, Math.min(100, pipeline.percent))}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            {pipeline.phase === 'error' && pipeline.error && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{pipeline.error}</span>
              </div>
            )}
          </section>
        </div>

        {/* Right: Ready Video Player & 1-Tap Download */}
        <div className="lg:col-span-5">
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/75 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Your Video Preview</h3>
              {videoUrl && (
                <span className="text-xs font-medium text-emerald-300">Ready to download</span>
              )}
            </div>

            {videoUrl ? (
              <div className="mt-3 space-y-3">
                <div className="overflow-hidden rounded-xl border border-zinc-800 bg-black">
                  <video
                    src={videoUrl}
                    controls
                    playsInline
                    className={`mx-auto w-full object-contain ${
                      aspectRatio === '16:9'
                        ? 'aspect-video'
                        : aspectRatio === '1:1'
                          ? 'aspect-square max-h-[440px]'
                          : aspectRatio === '4:5'
                            ? 'aspect-[4/5] max-h-[460px]'
                            : 'max-h-[480px]'
                    }`}
                  />
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                  <a
                    href={videoUrl}
                    download={videoFileName}
                    className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 text-sm font-bold text-zinc-950 transition-colors hover:bg-emerald-400"
                  >
                    <Download className="h-4 w-4" />
                    <span>⬇ Download MP4</span>
                  </a>
                  {onDownloadCoverPng && (
                    <button
                      type="button"
                      disabled={exportingCoverPng}
                      onClick={onDownloadCoverPng}
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-amber-400/45 bg-amber-500/15 px-4 text-sm font-semibold text-amber-100 transition-colors hover:bg-amber-500/25 disabled:opacity-60"
                    >
                      {exportingCoverPng ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ImageIcon className="h-4 w-4" />
                      )}
                      <span>{exportingCoverPng ? 'Saving PNG...' : 'Download Cover PNG'}</span>
                    </button>
                  )}
                  {canShareVideoFile && (
                    <button
                      type="button"
                      onClick={() => void handleShareVideo()}
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-4 text-sm font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/25"
                    >
                      <Share2 className="h-4 w-4" />
                      <span>Share / Save</span>
                    </button>
                  )}
                </div>
                <p className="text-center text-xs text-zinc-400">
                  Want a different look? Pick any Visual Style on the left and press Generate again
                  — your existing voice stays ready.
                </p>
              </div>
            ) : starterPreviewNode ? (
              <div className="space-y-2.5">
                {isBusy && (
                  <div className="mt-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-emerald-200">
                        {pipeline.message}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] font-bold text-white">
                        {Math.round(pipeline.percent)}%
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-900">
                      <div
                        className="h-full rounded-full bg-emerald-400 transition-all duration-200"
                        style={{ width: `${Math.max(4, Math.min(100, pipeline.percent))}%` }}
                      />
                    </div>
                  </div>
                )}
                {pipeline.phase === 'error' && pipeline.error && (
                  <div className="mt-2 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span>{pipeline.error}</span>
                  </div>
                )}
                {starterPreviewNode}
              </div>
            ) : (
              <div className="mt-3 flex min-h-[340px] flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-950/70 p-6 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-300">
                  <Sparkles className="h-7 w-7" />
                </div>
                <h4 className="mt-4 text-sm font-semibold text-white">
                  Your 1-minute video will appear here
                </h4>
                <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-zinc-400">
                  Enter a topic or pick a starter idea, choose a voice and visual style, then tap{' '}
                  <span className="font-semibold text-zinc-200">Generate 1-Minute Video</span>. No
                  API key needed.
                </p>
              </div>
            )}
          </section>

          {/* Built-in AI Master Blueprint & Surgical Single-Shot Editor */}
          {onChangeAiEditPrompt && onApplyAiEdit && (
            <section className="mt-4 rounded-2xl border border-zinc-800 bg-zinc-900/75 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-sky-400" />
                  <h4 className="text-xs font-semibold text-white">
                    AI Blueprint &amp; Surgical Shot Edit
                  </h4>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {shotCount > 0 && onToggleEditCurrentScene && (
                    <button
                      type="button"
                      onClick={onToggleEditCurrentScene}
                      className={`inline-flex min-h-[26px] items-center gap-1 rounded-md border px-2 text-[10px] font-semibold transition-colors ${
                        lockedEditShotIndex !== null
                          ? 'border-sky-400/65 bg-sky-500/20 text-sky-100'
                          : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-sky-400/50 hover:text-white'
                      }`}
                    >
                      <Crosshair className="h-3 w-3" />
                      <span>
                        {lockedEditShotIndex !== null
                          ? `Editing Scene #${lockedEditShotIndex + 1} (Locked)`
                          : `Edit Current Scene (#${activeShotIndex + 1})`}
                      </span>
                    </button>
                  )}
                  {canUndoJson && onUndoJson && (
                    <button
                      type="button"
                      onClick={onUndoJson}
                      className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/12 px-2 text-[10px] font-semibold text-amber-100 transition-colors hover:bg-amber-500/22"
                    >
                      <Undo2 className="h-3 w-3" />
                      <span>Undo ({undoCount})</span>
                    </button>
                  )}
                  {shotCount > 0 && (
                    <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                      {shotCount} {shotCount === 1 ? 'shot' : 'shots'} · Voiceover Safe
                    </span>
                  )}
                </div>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                Edit a single shot or timestamp (e.g., <span className="text-zinc-200">&ldquo;Change only Shot 2 to stickman pointing at a chart in study room&rdquo;</span> or <span className="text-zinc-200">&ldquo;Make this scene golden hour with rain&rdquo;</span>). Untouched shots &amp; voiceover stay preserved.
              </p>
              <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={aiEditPrompt}
                  onChange={(e) => onChangeAiEditPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && aiEditPrompt.trim() && !aiEditBusy && !isBusy) {
                      e.preventDefault();
                      onApplyAiEdit();
                    }
                  }}
                  placeholder="Change only Shot 2... or fix 0:05 to 0:10..."
                  className="min-h-[38px] flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={aiEditBusy || isBusy || !aiEditPrompt.trim()}
                  onClick={onApplyAiEdit}
                  className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-3.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {aiEditBusy ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Patching...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Apply AI Edit</span>
                    </>
                  )}
                </button>
              </div>
              {aiEditNotice && (
                <div className="mt-2.5 space-y-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-200">
                  <p>{aiEditNotice}</p>
                  {canQuickReExport && onReExportWithPreservedVoice && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onReExportWithPreservedVoice}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-[11px] font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Re-Export MP4 (Keep Preserved Voiceover)</span>
                    </button>
                  )}
                </div>
              )}
              {aiEditError && (
                <p className="mt-2 text-[11px] font-medium text-rose-300">{aiEditError}</p>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
