import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Flag,
  Pause,
  Play,
  RotateCcw,
  Save,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import type { BrowserExportFps } from '../../services/browserNativeMp4Engine';
import type { ImportJsonAutoFixResult } from '../../services/studioQolUtilities';

export interface StudioQolToolsDrawerProps {
  /** Collapsed by default so mobile canvas preview stays spacious */
  defaultOpen?: boolean;
  /** Active JSON validation & auto-fix report from import/paste */
  jsonReport: ImportJsonAutoFixResult | null;
  /** Optional quick handler to re-run auto-fix on current JSON */
  onRunAutoFix?: () => void;
  /** Audio Blob for scrubbing & Mark Shot End tap-to-sync */
  voiceAudioBlob?: Blob | null;
  /** Currently active shot index (0-based) */
  activeShotIndex: number;
  /** Current shot start offset in seconds */
  activeShotStartSec: number;
  /** Current preview scrub time in seconds (fallback if no audio element loaded) */
  previewTimeSec: number;
  /** Stamps the active shot's durationSec from current audio timestamp */
  onMarkShotEnd?: (audioTimeSec: number, shotIndex: number) => void;
  /** Feedback text after stamping durationSec */
  lastSyncNotice?: string | null;
  /** Triggers 1-click full-res PNG download of shot_1 at t = 0.05 */
  onDownloadThumbnailPng: () => Promise<void> | void;
  /** Current export resolution label for thumbnail button */
  thumbnailLabel: string;
  /** Whether thumbnail export is busy */
  exportingThumbnail?: boolean;
  /** Current FPS setting (30 or 60) */
  fps: BrowserExportFps;
  /** Toggle handler for 30fps Safe Mode */
  onChangeFps: (fps: BrowserExportFps) => void;
  /** Timestamp (ms) of last IndexedDB auto-save */
  autoSavedAtMs?: number | null;
  /** Whether an IndexedDB auto-saved backup is available to restore */
  hasAutoSaveBackup?: boolean;
  /** Handler to restore latest IndexedDB auto-save */
  onRestoreAutoSave?: () => void;
  /** Disable actions while rendering */
  disabled?: boolean;
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${mins}:${rem.toFixed(1).padStart(4, '0')}`;
}

export function StudioQolToolsDrawer({
  defaultOpen = false,
  jsonReport,
  onRunAutoFix,
  voiceAudioBlob = null,
  activeShotIndex,
  activeShotStartSec,
  previewTimeSec,
  onMarkShotEnd,
  lastSyncNotice,
  onDownloadThumbnailPng,
  thumbnailLabel,
  exportingThumbnail = false,
  fps,
  onChangeFps,
  autoSavedAtMs = null,
  hasAutoSaveBackup = false,
  onRestoreAutoSave,
  disabled = false,
}: StudioQolToolsDrawerProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [showJsonDetails, setShowJsonDetails] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioTimeSec, setAudioTimeSec] = useState(0);
  const [audioDurationSec, setAudioDurationSec] = useState(0);

  const audioUrl = useMemo(() => {
    if (!voiceAudioBlob || typeof URL === 'undefined' || !URL.createObjectURL) return null;
    return URL.createObjectURL(voiceAudioBlob);
  }, [voiceAudioBlob]);

  useEffect(() => {
    return () => {
      if (audioUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
        URL.revokeObjectURL(audioUrl);
      }
    };
  }, [audioUrl]);

  useEffect(() => {
    setAudioPlaying(false);
    setAudioTimeSec(0);
    setAudioDurationSec(0);
  }, [audioUrl]);

  const toggleAudioPlay = () => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    if (el.paused) {
      void el.play().catch(() => {});
      setAudioPlaying(true);
    } else {
      el.pause();
      setAudioPlaying(false);
    }
  };

  const handleMarkShotEnd = () => {
    if (!onMarkShotEnd) return;
    const stampedTime = audioUrl && audioDurationSec > 0 ? audioTimeSec : previewTimeSec;
    onMarkShotEnd(stampedTime, activeShotIndex);
  };

  const validatorBadge = useMemo(() => {
    if (!jsonReport) {
      return { text: 'JSON Ready', tone: 'border-zinc-700 bg-zinc-900 text-zinc-300' };
    }
    if (!jsonReport.ok || jsonReport.syntaxError) {
      return { text: 'Syntax Error', tone: 'border-rose-500/50 bg-rose-500/15 text-rose-200' };
    }
    const fixedCount = jsonReport.stats.hex8Fixed + jsonReport.stats.negativeYClamped;
    if (jsonReport.warnings.length > 0) {
      return {
        text: `${jsonReport.warnings.length} ref warn${fixedCount > 0 ? ` · ${fixedCount} fixed` : ''}`,
        tone: 'border-amber-500/50 bg-amber-500/15 text-amber-200',
      };
    }
    if (fixedCount > 0) {
      return {
        text: `${fixedCount} auto-fixed`,
        tone: 'border-sky-500/50 bg-sky-500/15 text-sky-200',
      };
    }
    return { text: 'JSON OK', tone: 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200' };
  }, [jsonReport]);

  const savedLabel = autoSavedAtMs
    ? `Saved ${new Date(autoSavedAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
    : 'Auto-save 10s';

  return (
    <div
      data-testid="studio-qol-tools-drawer"
      className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/75"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-[40px] w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-zinc-900/80"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Wrench className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          <span className="text-[11.5px] font-semibold text-zinc-100">Tools</span>
          <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${validatorBadge.tone}`}>
            {validatorBadge.text}
          </span>
          <span className="hidden items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-400 sm:inline-flex">
            <Save className="h-2.5 w-2.5 text-emerald-400" />
            {savedLabel}
          </span>
        </div>
        {open ? (
          <ChevronUp className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
        )}
      </button>

      {open && (
        <div className="space-y-3 border-t border-zinc-800/80 p-3">
          {/* 1. JSON Validator & Auto-Fixer */}
          <div className="space-y-1.5 rounded-lg border border-zinc-800 bg-zinc-900/60 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-200">
                {jsonReport && !jsonReport.ok ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                )}
                <span>JSON Validator &amp; Auto-Fixer</span>
              </div>
              <div className="flex items-center gap-1.5">
                {onRunAutoFix && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={onRunAutoFix}
                    className="rounded-md border border-sky-500/40 bg-sky-500/15 px-2 py-1 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                  >
                    Validate &amp; Fix
                  </button>
                )}
                {jsonReport && (jsonReport.fixes.length > 0 || jsonReport.warnings.length > 0 || jsonReport.syntaxError) && (
                  <button
                    type="button"
                    onClick={() => setShowJsonDetails((v) => !v)}
                    className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800"
                  >
                    {showJsonDetails ? 'Hide' : 'Details'}
                  </button>
                )}
              </div>
            </div>
            {jsonReport?.syntaxError && (
              <p className="rounded-md border border-rose-500/35 bg-rose-950/50 px-2 py-1 font-mono text-[10px] text-rose-200">
                {jsonReport.syntaxError}
              </p>
            )}
            {showJsonDetails && jsonReport && (
              <div className="max-h-28 space-y-1 overflow-y-auto pt-1 text-[10px]">
                {jsonReport.fixes.map((f, idx) => (
                  <p key={`fix-${idx}`} className="text-sky-200">
                    • {f}
                  </p>
                ))}
                {jsonReport.warnings.map((w, idx) => (
                  <p key={`warn-${idx}`} className="text-amber-200">
                    • {w}
                  </p>
                ))}
              </div>
            )}
          </div>

          {/* 2. Audio Scrub & Tap-to-Sync (Mark Shot End) */}
          <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/60 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-zinc-200">
                Audio Scrub &amp; Tap-to-Sync
              </span>
              <span className="font-mono text-[10px] text-zinc-400">
                Shot #{activeShotIndex + 1} (start {formatClock(activeShotStartSec)})
              </span>
            </div>
            {audioUrl && (
              <>
                <audio
                  ref={audioRef}
                  src={audioUrl}
                  onTimeUpdate={(e) => setAudioTimeSec(e.currentTarget.currentTime)}
                  onLoadedMetadata={(e) => setAudioDurationSec(e.currentTarget.duration || 0)}
                  onEnded={() => setAudioPlaying(false)}
                  className="hidden"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleAudioPlay}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-950 text-zinc-200 hover:bg-zinc-800"
                    title={audioPlaying ? 'Pause audio' : 'Play audio'}
                  >
                    {audioPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0.1, audioDurationSec || 1)}
                    step={0.05}
                    value={Math.min(audioTimeSec, audioDurationSec || 1)}
                    onChange={(e) => {
                      const nextT = Number(e.target.value);
                      setAudioTimeSec(nextT);
                      if (audioRef.current) audioRef.current.currentTime = nextT;
                    }}
                    className="h-1.5 flex-1 cursor-pointer accent-sky-400"
                  />
                  <span className="w-12 text-right font-mono text-[10px] text-zinc-300">
                    {formatClock(audioTimeSec)}
                  </span>
                </div>
              </>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={disabled || !onMarkShotEnd}
                onClick={handleMarkShotEnd}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-500/15 px-3 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/25 disabled:opacity-50"
              >
                <Flag className="h-3.5 w-3.5 text-amber-300" />
                <span>Mark Shot End</span>
              </button>
              <span className="font-mono text-[10px] text-zinc-400">
                Stamp: {formatClock(audioUrl && audioDurationSec > 0 ? audioTimeSec : previewTimeSec)}
              </span>
              {lastSyncNotice && (
                <span className="text-[10px] text-emerald-300">{lastSyncNotice}</span>
              )}
            </div>
          </div>

          {/* 3 & 4. Thumbnail PNG Export + 30fps Safe Mode + IndexedDB Auto-Save */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={disabled || exportingThumbnail}
              onClick={() => void onDownloadThumbnailPng()}
              className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/25 disabled:opacity-50 sm:w-auto sm:flex-none"
            >
              <Download className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
              <span>{exportingThumbnail ? 'Rendering PNG...' : `Download Thumbnail (PNG · ${thumbnailLabel})`}</span>
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={() => onChangeFps(fps === 30 ? 60 : 30)}
              className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-50 sm:flex-none ${
                fps === 30
                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
              }`}
              title="Toggle 30fps Safe Mode for long 80-90s videos on low-memory devices"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>30fps Safe Mode: {fps === 30 ? 'ON' : 'OFF'}</span>
            </button>

            <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-[10px] text-zinc-300">
              <Save className="h-3 w-3 shrink-0 text-emerald-400" />
              <span>{savedLabel}</span>
              {hasAutoSaveBackup && onRestoreAutoSave && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onRestoreAutoSave}
                  className="ml-1 inline-flex items-center gap-0.5 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-[9.5px] font-semibold text-sky-200 hover:bg-zinc-800"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  Restore
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
