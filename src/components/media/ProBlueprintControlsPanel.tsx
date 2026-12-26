import {
  CheckCircle2,
  Cpu,
  Film,
  Layers,
  Lock,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Type,
  Wand2,
  WifiOff,
  Zap,
} from 'lucide-react';
import { useMemo } from 'react';
import {
  PRO_DEPTH_MODE_OPTIONS,
  PRO_SEGMENTATION_OPTIONS,
  ProBlueprintCompilerConfig,
  ProDepthModePreset,
  ProSegmentationRule,
  segmentScriptByPacingRule,
} from '../../services/localScriptBlueprintCompiler';

interface ProBlueprintControlsPanelProps {
  config: ProBlueprintCompilerConfig;
  scriptText: string;
  onChangeScriptText: (next: string) => void;
  onChangeConfig: (
    patch: Partial<ProBlueprintCompilerConfig>,
    options?: { recalculateTiming?: boolean; resegment?: boolean },
  ) => void;
  onCompileLocalV5Json: () => void;
  onCompileAndExportMp4: () => void;
  onFocusCustomAiEdit: () => void;
  currentShotCount: number;
  currentTotalDurationSec: number;
  bgmEnabled: boolean;
  isExporting?: boolean;
  compileNotice?: string | null;
  offlineLocalOnlyMode: boolean;
  isBrowserOnline: boolean;
  onToggleOfflineLocalOnly: () => void;
  autoFixSanitizeJson: boolean;
  onToggleAutoFixSanitizeJson: () => void;
  onFixIssuesNow: () => void;
}

export function ProBlueprintControlsPanel({
  config,
  scriptText,
  onChangeScriptText,
  onChangeConfig,
  onCompileLocalV5Json,
  onCompileAndExportMp4,
  onFocusCustomAiEdit,
  currentShotCount,
  currentTotalDurationSec,
  bgmEnabled,
  isExporting = false,
  compileNotice,
  offlineLocalOnlyMode,
  isBrowserOnline,
  onToggleOfflineLocalOnly,
  autoFixSanitizeJson,
  onToggleAutoFixSanitizeJson,
  onFixIssuesNow,
}: ProBlueprintControlsPanelProps) {
  const previewMetrics = useMemo(() => {
    if (!scriptText.trim()) {
      return { shotCount: currentShotCount, durationSec: currentTotalDurationSec };
    }
    const segs = segmentScriptByPacingRule(scriptText, config.segmentationMode, config.wpm);
    const dur = Math.round(segs.reduce((acc, s) => acc + s.durationSec, 0) * 10) / 10;
    return { shotCount: segs.length, durationSec: dur };
  }, [scriptText, config.segmentationMode, config.wpm, currentShotCount, currentTotalDurationSec]);

  return (
    <div className="space-y-4 rounded-2xl border border-emerald-500/30 bg-zinc-900/80 p-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-300">
            <SlidersHorizontal className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-white">
                Hybrid Pro Mode — Direct JSON Blueprint Controls &amp; Local Compiler
              </h3>
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                <Cpu className="h-3 w-3" />
                <span>Offline-Ready Local Engine</span>
              </span>
              {(!isBrowserOnline || offlineLocalOnlyMode) && (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                  <WifiOff className="h-3 w-3" />
                  <span>{!isBrowserOnline ? 'Device Offline · 100% Local' : 'Local-Only Active'}</span>
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              Direct JSON blueprint rules with Layer-1 AI Strict Contract &amp; Layer-2 Auto-Sanitizer.
              Works 100% offline with zero API keys — compile valid v5 JSON &amp; export MP4 locally.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onFocusCustomAiEdit}
          className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl border border-sky-500/45 bg-sky-500/15 px-3 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500/25"
        >
          <Wand2 className="h-3.5 w-3.5" />
          <span>Custom AI Edit</span>
        </button>
      </div>

      {/* Master Switches: Auto-Trigger JSON + Auto-Fix & Guardrail JSON + Offline / Local-Only Mode */}
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-3">
        <button
          type="button"
          disabled={isExporting}
          onClick={() =>
            onChangeConfig({
              autoTriggerJsonBlueprint: !config.autoTriggerJsonBlueprint,
            })
          }
          className={`flex items-start justify-between gap-2.5 rounded-xl border p-3 text-left transition-colors disabled:opacity-50 ${
            config.autoTriggerJsonBlueprint
              ? 'border-emerald-400/65 bg-emerald-500/14 text-white'
              : 'border-zinc-800 bg-zinc-950/75 text-zinc-300 hover:border-zinc-700'
          }`}
        >
          <div className="flex items-start gap-2">
            <Zap
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                config.autoTriggerJsonBlueprint ? 'text-emerald-300' : 'text-zinc-500'
              }`}
            />
            <div>
              <div className="text-xs font-semibold">
                Auto-Trigger JSON Blueprint:{' '}
                <span
                  className={
                    config.autoTriggerJsonBlueprint ? 'text-emerald-300' : 'text-zinc-400'
                  }
                >
                  {config.autoTriggerJsonBlueprint ? 'ON' : 'OFF'}
                </span>
              </div>
              <p className="mt-0.5 text-[10.5px] leading-snug text-zinc-400">
                {config.autoTriggerJsonBlueprint
                  ? 'Automatically compiles pasted scripts into sanitized v5 JSON (with compact _aiBuilderContract) and binds live to the 2D/2.5D renderer.'
                  : 'Manual mode: draft scripts freely without auto-updating JSON until you click Compile or Apply.'}
              </p>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
              config.autoTriggerJsonBlueprint
                ? 'bg-emerald-500/25 text-emerald-200'
                : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            {config.autoTriggerJsonBlueprint ? 'ON' : 'OFF'}
          </span>
        </button>

        <div
          className={`flex flex-col justify-between gap-2 rounded-xl border p-3 text-left transition-colors ${
            autoFixSanitizeJson
              ? 'border-sky-400/65 bg-sky-500/12 text-white'
              : 'border-zinc-800 bg-zinc-950/75 text-zinc-300'
          }`}
        >
          <button
            type="button"
            disabled={isExporting}
            onClick={onToggleAutoFixSanitizeJson}
            className="flex w-full items-start justify-between gap-2 text-left disabled:opacity-50"
          >
            <div className="flex items-start gap-2">
              <ShieldCheck
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  autoFixSanitizeJson ? 'text-sky-300' : 'text-zinc-500'
                }`}
              />
              <div>
                <div className="text-xs font-semibold">
                  Auto-Fix &amp; Guardrail JSON:{' '}
                  <span className={autoFixSanitizeJson ? 'text-sky-300' : 'text-zinc-400'}>
                    {autoFixSanitizeJson ? 'ON' : 'OFF'}
                  </span>
                </div>
                <p className="mt-0.5 text-[10.5px] leading-snug text-zinc-400">
                  {autoFixSanitizeJson
                    ? 'Auto-fixes schema aliases, $refs, collisions, face layers & pacing.'
                    : 'Strict Untouched Mode: preserves exact authored x/y, scale, layers, customShapes & durations.'}
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                autoFixSanitizeJson
                  ? 'bg-sky-500/25 text-sky-200'
                  : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {autoFixSanitizeJson ? 'ON' : 'STRICT'}
            </span>
          </button>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={isExporting}
              onClick={onFixIssuesNow}
              className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-sky-400/45 bg-sky-500/15 px-2.5 text-[10.5px] font-semibold text-sky-100 transition-colors hover:bg-sky-500/25 disabled:opacity-50"
            >
              <Wand2 className="h-3 w-3" />
              <span>Auto-Fix Blueprint</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={isExporting}
          onClick={onToggleOfflineLocalOnly}
          className={`flex items-start justify-between gap-2.5 rounded-xl border p-3 text-left transition-colors disabled:opacity-50 ${
            offlineLocalOnlyMode || !isBrowserOnline
              ? 'border-amber-400/65 bg-amber-500/14 text-white'
              : 'border-zinc-800 bg-zinc-950/75 text-zinc-300 hover:border-zinc-700'
          }`}
        >
          <div className="flex items-start gap-2">
            <WifiOff
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                offlineLocalOnlyMode || !isBrowserOnline ? 'text-amber-300' : 'text-zinc-500'
              }`}
            />
            <div>
              <div className="text-xs font-semibold">
                Offline / Local-Only Mode:{' '}
                <span
                  className={
                    offlineLocalOnlyMode || !isBrowserOnline ? 'text-amber-300' : 'text-zinc-400'
                  }
                >
                  {offlineLocalOnlyMode ? 'ON' : !isBrowserOnline ? 'AUTO (OFFLINE)' : 'OFF'}
                </span>
              </div>
              <p className="mt-0.5 text-[10.5px] leading-snug text-zinc-400">
                Runs compiler, Canvas 2D/2.5D + WebCodecs MP4 export, Custom Character Library,
                uploaded audio &amp; browser speech 100% locally with zero network calls.
              </p>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
              offlineLocalOnlyMode || !isBrowserOnline
                ? 'bg-amber-500/25 text-amber-200'
                : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            {offlineLocalOnlyMode || !isBrowserOnline ? 'LOCAL' : 'AUTO'}
          </span>
        </button>
      </div>

      {/* Control 1: Scene & 2.5D Depth Preset */}
      <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-zinc-100">
            <Layers className="h-3.5 w-3.5 text-emerald-400" />
            <span>Scene &amp; 2.5D Depth Preset</span>
          </div>
          <span className="font-mono text-[10px] text-zinc-400">
            blueprintConfig.depthMode → shot.depthPreset + shot.easing
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {PRO_DEPTH_MODE_OPTIONS.map((opt) => {
            const active = config.depthMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={isExporting}
                onClick={() =>
                  onChangeConfig({ depthMode: opt.id as ProDepthModePreset })
                }
                className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-colors disabled:opacity-50 ${
                  active
                    ? 'border-emerald-500/65 bg-emerald-500/14 text-white'
                    : 'border-zinc-800 bg-zinc-900/75 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1.5">
                  <span className="text-xs font-semibold">{opt.label}</span>
                  {active && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
                </div>
                <span className="mt-1 text-[10px] leading-snug text-zinc-400">
                  {opt.shortDesc}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Control 2 & 3: Auto-Pacing & Timing Rule + Typography & 1080x1920 Devanagari Safe-Zone Lock */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {/* Auto-Pacing & Timing Rule */}
        <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-zinc-100">
              <Timer className="h-3.5 w-3.5 text-amber-400" />
              <span>Auto-Pacing &amp; Timing Rule</span>
            </div>
            <span className="rounded bg-amber-500/15 px-2 py-0.5 font-mono text-[10.5px] font-bold text-amber-300">
              {config.wpm} WPM
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10.5px] text-zinc-400">
              <span>Speaking Speed (100 slow · 145 natural · 200 brisk)</span>
              <span className="font-mono text-zinc-300">
                ~{previewMetrics.shotCount} shots · {previewMetrics.durationSec.toFixed(1)}s
              </span>
            </div>
            <input
              type="range"
              min={100}
              max={200}
              step={5}
              value={config.wpm}
              disabled={isExporting}
              onChange={(e) =>
                onChangeConfig(
                  { wpm: Number(e.target.value) },
                  { recalculateTiming: true },
                )
              }
              className="h-1.5 w-full cursor-pointer accent-amber-400"
            />
          </div>

          <label className="block space-y-1">
            <span className="text-[10.5px] font-medium text-zinc-400">
              Sentence / Punctuation Shot Segmentation
            </span>
            <select
              value={config.segmentationMode}
              disabled={isExporting}
              onChange={(e) =>
                onChangeConfig({
                  segmentationMode: e.target.value as ProSegmentationRule,
                })
              }
              className="min-h-[34px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none disabled:opacity-50"
            >
              {PRO_SEGMENTATION_OPTIONS.map((seg) => (
                <option key={seg.id} value={seg.id}>
                  {seg.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Typography & 1080x1920 Devanagari Safe-Zone Lock */}
        <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-zinc-100">
              <Type className="h-3.5 w-3.5 text-sky-400" />
              <span>Typography &amp; 1080×1920 Devanagari Safe-Zone Lock</span>
            </div>
            <span
              className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                config.safeZoneLock1080x1920
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {config.safeZoneLock1080x1920 ? 'LOCKED' : 'FREE'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={isExporting}
              onClick={() =>
                onChangeConfig({ safeZoneLock1080x1920: !config.safeZoneLock1080x1920 })
              }
              className={`flex items-start gap-2 rounded-lg border p-2.5 text-left transition-colors ${
                config.safeZoneLock1080x1920
                  ? 'border-emerald-500/55 bg-emerald-500/12 text-white'
                  : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700'
              }`}
            >
              <Lock
                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                  config.safeZoneLock1080x1920 ? 'text-emerald-400' : 'text-zinc-500'
                }`}
              />
              <div>
                <div className="text-[11px] font-semibold">
                  1080×1920 Safe-Zone: {config.safeZoneLock1080x1920 ? 'ON' : 'OFF'}
                </div>
                <div className="mt-0.5 text-[10px] text-zinc-400">
                  Keeps captions clear of Reels/Shorts UI edges (Y 82.5% · W 84%).
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={isExporting}
              onClick={() =>
                onChangeConfig({ devanagariAutoShrink: !config.devanagariAutoShrink })
              }
              className={`flex items-start gap-2 rounded-lg border p-2.5 text-left transition-colors ${
                config.devanagariAutoShrink
                  ? 'border-sky-500/55 bg-sky-500/12 text-white'
                  : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700'
              }`}
            >
              <ShieldCheck
                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                  config.devanagariAutoShrink ? 'text-sky-400' : 'text-zinc-500'
                }`}
              />
              <div>
                <div className="text-[11px] font-semibold">
                  Devanagari auto_shrink: {config.devanagariAutoShrink ? 'ON' : 'OFF'}
                </div>
                <div className="mt-0.5 text-[10px] text-zinc-400">
                  Prevents Hindi/Unicode matra overflow across every shot.
                </div>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Zero-AI Script-to-JSON-to-MP4 Local Compiler Box */}
      <div className="space-y-2.5 rounded-xl border border-emerald-500/35 bg-zinc-950/85 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
            <span>Zero-AI Script-to-JSON-to-MP4 Compiler (No API Key Needed)</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
            <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-zinc-300">
              audio.bgmEnabled: {bgmEnabled ? 'true' : 'false'}
            </span>
            <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
              v5 Blueprint · Strict Contract
            </span>
          </div>
        </div>

        <textarea
          value={scriptText}
          onChange={(e) => onChangeScriptText(e.target.value)}
          rows={3}
          disabled={isExporting}
          placeholder="Paste any plain script (or Blueprint JSON) in Hindi, Hinglish, English, or any language — no API key or internet required. Auto-Trigger compiles v5 JSON live when ON..."
          className="w-full rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-xs leading-relaxed text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none disabled:opacity-50"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isExporting || !scriptText.trim()}
              onClick={onCompileLocalV5Json}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Compile Local v5 JSON (0 AI)</span>
            </button>

            <button
              type="button"
              disabled={isExporting || !scriptText.trim()}
              onClick={onCompileAndExportMp4}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-400/55 bg-emerald-500/15 px-4 text-xs font-bold text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Film className="h-3.5 w-3.5" />
              <span>Compile &amp; Export MP4</span>
            </button>
          </div>

          <span className="text-[10.5px] text-zinc-400">
            100% offline-ready JavaScript · 0 tokens · live-synced with JSON &amp; visual editor
          </span>
        </div>

        {compileNotice && (
          <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>{compileNotice}</span>
          </div>
        )}
      </div>
    </div>
  );
}
