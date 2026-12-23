import React, { useRef } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  KeyRound,
  Loader2,
  Mic,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  ALL_MOTION_PRESETS,
  ALL_TRANSITION_PRESETS,
  CAPTION_ANIMATION_OPTIONS,
  CAPTION_VISUAL_PRESETS,
  DIRECTOR_PRESET_OPTIONS,
  formatTimeMMSS,
  FRAMING_MODE_OPTIONS,
  getCanvasDimensions,
  MOTION_PRESET_LABELS,
  TRANSITION_PRESET_LABELS,
} from './reelEngine';
import {
  AiDirectorStatus,
  CaptionAnimationStyle,
  CaptionStyleConfig,
  CaptionVerticalPosition,
  CaptionVisualPreset,
  DirectorPresetId,
  FramingMode,
  MotionPreset,
  QuickReelAspectRatio,
  QuickReelResolution,
  ReelMediaClip,
  TimedCaptionCue,
  TransitionPreset,
} from './types';

interface AutoDirectorCaptionsSectionProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  aspectRatio: QuickReelAspectRatio;
  resolution: QuickReelResolution;
  onChangeAspectRatio: (ratio: QuickReelAspectRatio) => void;
  onChangeResolution: (res: QuickReelResolution) => void;
  defaultFramingMode: FramingMode;
  onChangeDefaultFramingMode: (mode: FramingMode) => void;
  defaultTransition: TransitionPreset;
  onChangeDefaultTransition: (transition: TransitionPreset) => void;
  clips: ReelMediaClip[];
  voiceoverDurationSec: number | null;
  hasVoiceover: boolean;
  voiceoverStartDelaySec: number;
  totalDurationSec: number;
  directorPreset: DirectorPresetId;
  onChangeDirectorPreset: (preset: DirectorPresetId) => void;
  includeIntroCard: boolean;
  onToggleIntroCard: (enabled: boolean) => void;
  introTitleText: string;
  onChangeIntroTitleText: (text: string) => void;
  includeOutroCard: boolean;
  onToggleOutroCard: (enabled: boolean) => void;
  outroCtaText: string;
  onChangeOutroCtaText: (text: string) => void;
  onAutoCreateTimeline: () => void;
  onUpdateClip: (
    id: string,
    patch: Partial<Pick<ReelMediaClip, 'durationSec' | 'motionPreset' | 'caption' | 'framingMode'>>,
  ) => void;
  scriptRawText: string;
  onChangeScriptRawText: (text: string) => void;
  onUploadSrtFile: (file: File) => void;
  parsedCues: TimedCaptionCue[];
  captionModeDetected: 'lines' | 'srt';
  captionStyle: CaptionStyleConfig;
  onChangeCaptionStyle: (patch: Partial<CaptionStyleConfig>) => void;
  onApplyCaptionPreset: (preset: CaptionVisualPreset) => void;
  onUpdateCaptionCue: (
    cueIndex: number,
    patch: { text?: string; startDeltaSec?: number; endDeltaSec?: number },
  ) => void;
  aiStatus: AiDirectorStatus;
  aiPlanningBusy: boolean;
  aiDirectorNotice: string | null;
  onAiAutoPlanReel: () => void;
  aiCaptionBusy: boolean;
  aiCaptionNotice: string | null;
  onAiGenerateCaptions: () => void;
  onAiTranscribeAudioToSrt: () => void;
}

const ASPECT_PRESETS: Array<{ id: QuickReelAspectRatio; label: string; tag: string }> = [
  { id: '9:16', label: '9:16', tag: 'Shorts / Reels' },
  { id: '16:9', label: '16:9', tag: 'YouTube' },
  { id: '1:1', label: '1:1', tag: 'Square' },
];

const CAPTION_COLORS = ['#ffffff', '#fde047', '#34d399', '#38bdf8', '#fb7185'];

export const AutoDirectorCaptionsSection: React.FC<AutoDirectorCaptionsSectionProps> = ({
  isOpen,
  onToggleOpen,
  aspectRatio,
  resolution,
  onChangeAspectRatio,
  onChangeResolution,
  defaultFramingMode,
  onChangeDefaultFramingMode,
  defaultTransition,
  onChangeDefaultTransition,
  clips,
  voiceoverDurationSec,
  hasVoiceover,
  voiceoverStartDelaySec,
  totalDurationSec,
  directorPreset,
  onChangeDirectorPreset,
  includeIntroCard,
  onToggleIntroCard,
  introTitleText,
  onChangeIntroTitleText,
  includeOutroCard,
  onToggleOutroCard,
  outroCtaText,
  onChangeOutroCtaText,
  onAutoCreateTimeline,
  onUpdateClip,
  scriptRawText,
  onChangeScriptRawText,
  onUploadSrtFile,
  parsedCues,
  captionModeDetected,
  captionStyle,
  onChangeCaptionStyle,
  onApplyCaptionPreset,
  onUpdateCaptionCue,
  aiStatus,
  aiPlanningBusy,
  aiDirectorNotice,
  onAiAutoPlanReel,
  aiCaptionBusy,
  aiCaptionNotice,
  onAiGenerateCaptions,
  onAiTranscribeAudioToSrt,
}) => {
  const srtInputRef = useRef<HTMLInputElement>(null);
  const dims = getCanvasDimensions(aspectRatio, resolution);
  const canGenerate = clips.length > 0 || includeIntroCard || includeOutroCard;

  return (
    <section
      aria-labelledby="quick-reel-director-heading"
      className="min-w-0 rounded-2xl border border-zinc-800/90 bg-zinc-900/75"
    >
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-zinc-900 touch-manipulation"
      >
        <div>
          <h2 id="quick-reel-director-heading" className="text-base font-semibold text-zinc-100">
            2. Auto-Director & Captions
          </h2>
          <p className="text-xs text-zinc-400 tabular-nums">
            {aspectRatio} ({dims.width}×{dims.height}) · {formatTimeMMSS(totalDurationSec)} total ·{' '}
            {parsedCues.length} {parsedCues.length === 1 ? 'caption' : 'captions'}
          </p>
        </div>
        {isOpen ? (
          <ChevronUp className="h-5 w-5 shrink-0 text-zinc-400" />
        ) : (
          <ChevronDown className="h-5 w-5 shrink-0 text-zinc-400" />
        )}
      </button>

      {isOpen && (
        <div className="space-y-5 border-t border-zinc-800/80 p-4">
          {/* Aspect Ratio, Quality, Smart Framing & Default Transition */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-zinc-200">Canvas Aspect Ratio & Quality</h3>
              <div
                role="group"
                aria-label="Export resolution quality"
                className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1"
              >
                {(['720p', '1080p'] as QuickReelResolution[]).map((res) => (
                  <button
                    key={res}
                    type="button"
                    onClick={() => onChangeResolution(res)}
                    className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap touch-manipulation ${
                      resolution === res
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {res === '720p' ? '720p Fast' : '1080p HD'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {ASPECT_PRESETS.map((preset) => {
                const presetDims = getCanvasDimensions(preset.id, resolution);
                const active = aspectRatio === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChangeAspectRatio(preset.id)}
                    className={`flex min-h-[56px] flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-colors touch-manipulation ${
                      active
                        ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <span className="text-sm font-semibold">{preset.label}</span>
                    <span className="text-[11px] text-zinc-400">
                      {preset.tag} · {presetDims.width}×{presetDims.height}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Smart Framing Mode & Global Default Transition */}
            <div className="grid gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3 sm:grid-cols-12 sm:items-end">
              <div className="space-y-1.5 sm:col-span-7">
                <span className="block text-xs font-medium text-zinc-300">
                  Smart Framing (All Clips)
                </span>
                <div
                  role="radiogroup"
                  aria-label="Default Framing Mode"
                  className="grid grid-cols-2 gap-1.5"
                >
                  {FRAMING_MODE_OPTIONS.map((opt) => {
                    const selected = defaultFramingMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => onChangeDefaultFramingMode(opt.id)}
                        className={`flex min-h-[44px] flex-col justify-center rounded-lg border px-2.5 py-1.5 text-left transition-colors touch-manipulation ${
                          selected
                            ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-100'
                            : 'border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <span className="text-xs font-semibold leading-tight">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block space-y-1.5 sm:col-span-5">
                <span className="block text-xs font-medium text-zinc-300">Default Transition</span>
                <select
                  value={defaultTransition}
                  onChange={(e) => onChangeDefaultTransition(e.target.value as TransitionPreset)}
                  aria-label="Default Reel Transition"
                  className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-100 focus:border-emerald-500 focus:outline-none"
                >
                  {ALL_TRANSITION_PRESETS.map((tr) => (
                    <option key={tr} value={tr}>
                      {TRANSITION_PRESET_LABELS[tr]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Smart Auto-Director Preset & Virtual Cards */}
          <div className="space-y-3 border-t border-zinc-800/80 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/75 px-3 py-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span
                  data-testid="ai-director-status-pill"
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    aiStatus.ready
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                  }`}
                >
                  <KeyRound className="h-3 w-3 shrink-0" />
                  <span>{aiStatus.badgeLabel}</span>
                </span>
                <span className="truncate text-[11px] text-zinc-400">
                  {aiStatus.ready
                    ? aiStatus.providerSummary
                    : 'Optional • Uses Your Connected Free API Key'}
                </span>
              </div>
              {!aiStatus.ready && (
                <a
                  href="#/keys"
                  className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-medium text-emerald-300 transition-colors hover:bg-zinc-800 whitespace-nowrap"
                >
                  <span>Open API Keys</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium text-zinc-200">
                Smart Auto-Director Preset (Zero API)
              </h3>
              <div
                role="radiogroup"
                aria-label="Director Preset"
                className="grid gap-2 sm:grid-cols-3"
              >
                {DIRECTOR_PRESET_OPTIONS.map((opt) => {
                  const selected = directorPreset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => onChangeDirectorPreset(opt.id)}
                      className={`flex min-h-[52px] flex-col justify-center rounded-xl border px-3 py-2 text-left transition-colors touch-manipulation ${
                        selected
                          ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-100'
                          : 'border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <span className="text-xs font-semibold">{opt.label}</span>
                      <span className="mt-0.5 text-[11px] leading-snug text-zinc-400">
                        {opt.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Intro Title Card & Outro CTA Card */}
            <div className="grid gap-2.5 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-200">Intro Title Card</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={includeIntroCard}
                    onClick={() => onToggleIntroCard(!includeIntroCard)}
                    aria-label="Toggle Intro Title Card"
                    className={`min-h-[36px] min-w-[64px] rounded-lg border px-2.5 text-xs font-semibold transition-colors touch-manipulation ${
                      includeIntroCard
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    {includeIntroCard ? 'On' : 'Off'}
                  </button>
                </div>
                {includeIntroCard && (
                  <input
                    type="text"
                    value={introTitleText}
                    onChange={(e) => onChangeIntroTitleText(e.target.value)}
                    placeholder="Hook or project title..."
                    aria-label="Intro title card text"
                    className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                  />
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-200">Outro CTA Card</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={includeOutroCard}
                    onClick={() => onToggleOutroCard(!includeOutroCard)}
                    aria-label="Toggle Outro CTA Card"
                    className={`min-h-[36px] min-w-[64px] rounded-lg border px-2.5 text-xs font-semibold transition-colors touch-manipulation ${
                      includeOutroCard
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    {includeOutroCard ? 'On' : 'Off'}
                  </button>
                </div>
                {includeOutroCard && (
                  <input
                    type="text"
                    value={outroCtaText}
                    onChange={(e) => onChangeOutroCtaText(e.target.value)}
                    placeholder="Follow / Subscribe"
                    aria-label="Outro CTA card text"
                    className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                  />
                )}
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-zinc-400">
                {voiceoverDurationSec && voiceoverDurationSec > 0.5
                  ? `Syncs EDL cleanly to ${voiceoverDurationSec.toFixed(1)}s voiceover`
                  : 'Builds EDL using preset pacing (default ~3s/clip)'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="ai-auto-plan-btn"
                  onClick={onAiAutoPlanReel}
                  disabled={aiPlanningBusy}
                  title="Optional • Uses Your Connected Free API Key"
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-indigo-400/50 bg-indigo-500/15 px-3.5 py-2 text-xs font-semibold text-indigo-100 transition-colors hover:bg-indigo-500/25 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap touch-manipulation"
                >
                  {aiPlanningBusy ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                  ) : (
                    <Wand2 className="h-4 w-4 shrink-0 text-indigo-300" />
                  )}
                  <span>✨ AI Auto-Plan Reel (Optional)</span>
                </button>
                <button
                  type="button"
                  onClick={onAutoCreateTimeline}
                  disabled={!canGenerate}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500 whitespace-nowrap touch-manipulation"
                >
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>Auto-Create Reel Timeline</span>
                </button>
              </div>
            </div>

            {aiDirectorNotice && (
              <div
                role="status"
                data-testid="ai-director-notice"
                className="rounded-xl border border-indigo-400/35 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-100"
              >
                {aiDirectorNotice}
              </div>
            )}

            {clips.length > 0 && (
              <div className="space-y-2.5">
                {clips.map((clip, idx) => (
                  <div
                    key={clip.id}
                    className="grid gap-2.5 rounded-xl border border-zinc-800/80 bg-zinc-950/65 p-3 sm:grid-cols-12 sm:items-end"
                  >
                    <div className="sm:col-span-3">
                      <span className="block truncate text-xs font-medium text-zinc-300">
                        {idx + 1}. {clip.cardTitle || clip.name}
                      </span>
                      <label className="mt-1 block">
                        <span className="sr-only">Duration in seconds for clip {idx + 1}</span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0.5}
                            max={120}
                            step={0.5}
                            value={clip.durationSec}
                            onChange={(e) =>
                              onUpdateClip(clip.id, {
                                durationSec: Math.max(0.5, Number(e.target.value) || 0.5),
                              })
                            }
                            aria-label={`Clip ${idx + 1} duration seconds`}
                            className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-sm text-zinc-100 tabular-nums focus:border-emerald-500 focus:outline-none"
                          />
                          <span className="text-xs text-zinc-400">sec</span>
                        </div>
                      </label>
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block">
                        <span className="mb-1 block text-xs text-zinc-400">Motion Preset</span>
                        <select
                          value={clip.motionPreset}
                          onChange={(e) =>
                            onUpdateClip(clip.id, {
                              motionPreset: e.target.value as MotionPreset,
                            })
                          }
                          aria-label={`Clip ${idx + 1} motion preset`}
                          className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
                        >
                          {ALL_MOTION_PRESETS.map((preset) => (
                            <option key={preset} value={preset}>
                              {MOTION_PRESET_LABELS[preset]}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="sm:col-span-5">
                      <label className="block">
                        <span className="mb-1 block text-xs text-zinc-400">
                          Clip Caption Override
                        </span>
                        <input
                          type="text"
                          value={clip.caption}
                          onChange={(e) =>
                            onUpdateClip(clip.id, { caption: e.target.value })
                          }
                          placeholder="Uses script/SRT if blank"
                          aria-label={`Clip ${idx + 1} caption text`}
                          className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Captions / Subtitles */}
          <div className="space-y-3 border-t border-zinc-800/80 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-medium text-zinc-200">
                  Captions / Subtitles (Script Lines or .SRT)
                </h3>
                <p className="text-xs text-zinc-400">
                  {parsedCues.length === 0
                    ? 'Paste one line per caption or upload an .srt subtitle file'
                    : captionModeDetected === 'srt'
                      ? `${parsedCues.length} timed SRT captions loaded`
                      : voiceoverDurationSec && voiceoverDurationSec > 0.5
                        ? `${parsedCues.length} lines synced to ${voiceoverDurationSec.toFixed(1)}s VO${voiceoverStartDelaySec > 0 ? ` (+${voiceoverStartDelaySec.toFixed(1)}s delay)` : ''}`
                        : `${parsedCues.length} script lines distributed evenly across ${formatTimeMMSS(totalDurationSec)}`}
                </p>
              </div>
              <input
                ref={srtInputRef}
                type="file"
                accept=".srt,text/plain"
                className="sr-only"
                aria-label="Upload SRT subtitle file"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onUploadSrtFile(file);
                    e.target.value = '';
                  }
                }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="ai-generate-captions-btn"
                  onClick={onAiGenerateCaptions}
                  disabled={aiCaptionBusy}
                  title="Optional • Uses Your Connected Free API Key"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-indigo-400/45 bg-indigo-500/15 px-3 text-xs font-semibold text-indigo-100 transition-colors hover:bg-indigo-500/25 disabled:opacity-50 whitespace-nowrap touch-manipulation"
                >
                  {aiCaptionBusy ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
                  )}
                  <span>✨ Generate Captions with AI</span>
                </button>
                {hasVoiceover && (
                  <button
                    type="button"
                    data-testid="ai-audio-srt-btn"
                    onClick={onAiTranscribeAudioToSrt}
                    disabled={aiCaptionBusy}
                    title="Optional • Uses Connected Gemini/Groq Key"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20 disabled:opacity-50 whitespace-nowrap touch-manipulation"
                  >
                    <Mic className="h-3.5 w-3.5 shrink-0" />
                    <span>✨ Audio → .SRT (AI)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => srtInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap touch-manipulation"
                >
                  <FileText className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>Upload .SRT</span>
                </button>
              </div>
            </div>

            <p className="text-[11px] text-zinc-400">
              Optional • Uses Your Connected Free API Key (splits 4–7 word Reels lines, synced to Voiceover delay)
            </p>

            {aiCaptionNotice && (
              <div
                role="status"
                data-testid="ai-caption-notice"
                className="rounded-xl border border-indigo-400/35 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-100"
              >
                {aiCaptionNotice}
              </div>
            )}

            <textarea
              rows={4}
              value={scriptRawText}
              onChange={(e) => onChangeScriptRawText(e.target.value)}
              aria-label="Captions script or SRT text"
              placeholder={
                'Hook line goes first\nExplain the key benefit here\nCall to action at the end'
              }
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
            />

            {/* Creator Presets & Animation Style */}
            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-zinc-300">
                  Reels Creator Style Presets
                </span>
                <div
                  role="radiogroup"
                  aria-label="Caption Visual Presets"
                  className="grid gap-2 sm:grid-cols-3"
                >
                  {CAPTION_VISUAL_PRESETS.map((preset) => {
                    const active = captionStyle.visualPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onApplyCaptionPreset(preset.id)}
                        className={`flex min-h-[50px] flex-col justify-center rounded-xl border px-3 py-2 text-left transition-colors touch-manipulation ${
                          active
                            ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-100'
                            : 'border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <span className="text-xs font-semibold">{preset.label}</span>
                        <span className="mt-0.5 text-[10px] leading-snug text-zinc-400">
                          {preset.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-zinc-300">
                  Caption Animation Style
                </span>
                <div
                  role="radiogroup"
                  aria-label="Caption Animation Style"
                  className="grid gap-2 sm:grid-cols-3"
                >
                  {CAPTION_ANIMATION_OPTIONS.map((anim) => {
                    const selected = captionStyle.animationStyle === anim.id;
                    return (
                      <button
                        key={anim.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() =>
                          onChangeCaptionStyle({
                            animationStyle: anim.id as CaptionAnimationStyle,
                          })
                        }
                        className={`flex min-h-[48px] flex-col justify-center rounded-xl border px-3 py-1.5 text-left transition-colors touch-manipulation ${
                          selected
                            ? 'border-amber-400/70 bg-amber-500/15 text-amber-100'
                            : 'border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <span className="text-xs font-semibold">{anim.label}</span>
                        <span className="text-[10px] text-zinc-400">{anim.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Caption Styling Controls */}
            <div className="grid gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <div className="flex justify-between text-xs text-zinc-400 tabular-nums">
                  <span>Font Size</span>
                  <span>{captionStyle.fontSizePx}px</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={56}
                  value={captionStyle.fontSizePx}
                  onChange={(e) =>
                    onChangeCaptionStyle({ fontSizePx: Number(e.target.value) })
                  }
                  aria-label="Caption font size"
                  className="h-2 w-full accent-emerald-500"
                />
              </label>

              <div>
                <span className="mb-1.5 block text-xs text-zinc-400">Vertical Position</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['top', 'center', 'bottom'] as CaptionVerticalPosition[]).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => onChangeCaptionStyle({ verticalPosition: pos })}
                      className={`min-h-[44px] rounded-xl border px-2 text-xs font-medium capitalize transition-colors touch-manipulation ${
                        captionStyle.verticalPosition === pos
                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {pos}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-zinc-400">Text Color</span>
                <div className="flex items-center gap-1.5">
                  {CAPTION_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onChangeCaptionStyle({ textColor: hex })}
                      aria-label={`Select caption color ${hex}`}
                      className={`h-9 w-9 rounded-lg border-2 transition-transform touch-manipulation ${
                        captionStyle.textColor.toLowerCase() === hex
                          ? 'scale-105 border-emerald-400'
                          : 'border-zinc-700'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={captionStyle.textColor}
                    onChange={(e) => onChangeCaptionStyle({ textColor: e.target.value })}
                    aria-label="Custom caption color picker"
                    className="h-9 w-10 cursor-pointer rounded-lg border border-zinc-700 bg-zinc-900 p-0.5"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-zinc-300">Highlight Background Pill</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={captionStyle.highlightPill}
                  onClick={() =>
                    onChangeCaptionStyle({ highlightPill: !captionStyle.highlightPill })
                  }
                  className={`min-h-[44px] min-w-[76px] rounded-xl border px-3 text-xs font-semibold transition-colors touch-manipulation ${
                    captionStyle.highlightPill
                      ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {captionStyle.highlightPill ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            {/* Inline Caption Editor List */}
            {parsedCues.length > 0 && (
              <div className="space-y-2 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-200">
                    Inline Caption Editor ({parsedCues.length})
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    Edit text or shift Start/End by ±0.5s
                  </span>
                </div>

                <div className="max-h-[260px] space-y-2 overflow-y-auto pr-1">
                  {parsedCues.map((cue, idx) => (
                    <div
                      key={cue.id}
                      className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/80 p-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-emerald-300 tabular-nums">
                          #{idx + 1} · {cue.startSec.toFixed(1)}s → {cue.endSec.toFixed(1)}s
                        </span>

                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onUpdateCaptionCue(idx, { startDeltaSec: -0.5 })}
                            aria-label={`Shift caption ${idx + 1} start earlier 0.5s`}
                            className="min-h-[32px] rounded-md border border-zinc-700 bg-zinc-950 px-2 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 touch-manipulation"
                          >
                            Start -0.5s
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateCaptionCue(idx, { startDeltaSec: 0.5 })}
                            aria-label={`Shift caption ${idx + 1} start later 0.5s`}
                            className="min-h-[32px] rounded-md border border-zinc-700 bg-zinc-950 px-2 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 touch-manipulation"
                          >
                            Start +0.5s
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateCaptionCue(idx, { endDeltaSec: -0.5 })}
                            aria-label={`Shift caption ${idx + 1} end earlier 0.5s`}
                            className="min-h-[32px] rounded-md border border-zinc-700 bg-zinc-950 px-2 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 touch-manipulation"
                          >
                            End -0.5s
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateCaptionCue(idx, { endDeltaSec: 0.5 })}
                            aria-label={`Shift caption ${idx + 1} end later 0.5s`}
                            className="min-h-[32px] rounded-md border border-zinc-700 bg-zinc-950 px-2 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 touch-manipulation"
                          >
                            End +0.5s
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={cue.text}
                        onChange={(e) => onUpdateCaptionCue(idx, { text: e.target.value })}
                        aria-label={`Edit caption ${idx + 1} text`}
                        className="min-h-[40px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
