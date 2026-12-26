import { Lock, Monitor, Smartphone, Square, Unlock } from 'lucide-react';
import {
  BrowserExportFps,
  BrowserExportResolution,
  resolveBrowserExportDimensions,
} from '../../services/browserNativeMp4Engine';
import { RenderAspectRatio } from '../../services/mp4DirectorService';

export interface UnifiedExportSettingsBarProps {
  aspectRatio: RenderAspectRatio;
  onChangeAspectRatio: (ratio: RenderAspectRatio) => void;
  resolution: BrowserExportResolution;
  onChangeResolution: (res: BrowserExportResolution) => void;
  fps: BrowserExportFps;
  onChangeFps: (fps: BrowserExportFps) => void;
  aspectRatioLocked?: boolean;
  onToggleAspectRatioLock?: () => void;
  hasLoadedBlueprint?: boolean;
  detectedJsonAspectRatio?: RenderAspectRatio | null;
  disabled?: boolean;
  hasCustomPresetOverride?: boolean;
  onClearCustomPreset?: () => void;
  variant?: 'simple' | 'pro';
}

const ASPECT_OPTIONS: ReadonlyArray<{
  value: RenderAspectRatio;
  label: string;
  sub: string;
  icon: typeof Smartphone;
}> = [
  { value: '9:16', label: '9:16', sub: 'Reel', icon: Smartphone },
  { value: '4:5', label: '4:5', sub: 'IG Feed', icon: Smartphone },
  { value: '1:1', label: '1:1', sub: 'Square', icon: Square },
  { value: '16:9', label: '16:9', sub: 'Wide', icon: Monitor },
];

const RESOLUTION_OPTIONS: ReadonlyArray<{
  value: BrowserExportResolution;
  label: string;
}> = [
  { value: '1080p', label: '1080p FHD' },
  { value: '720p', label: '720p HD' },
  { value: '480p', label: '480p Draft' },
];

const FPS_OPTIONS: ReadonlyArray<{
  value: BrowserExportFps;
  sub: string;
}> = [
  { value: 24, sub: 'Cinema' },
  { value: 30, sub: 'Fast' },
  { value: 60, sub: 'Smooth' },
];

export function UnifiedExportSettingsBar({
  aspectRatio,
  onChangeAspectRatio,
  resolution,
  onChangeResolution,
  fps,
  onChangeFps,
  aspectRatioLocked = false,
  onToggleAspectRatioLock,
  hasLoadedBlueprint = false,
  detectedJsonAspectRatio = null,
  disabled = false,
  hasCustomPresetOverride = false,
  onClearCustomPreset,
  variant = 'simple',
}: UnifiedExportSettingsBarProps) {
  const showLockButton = Boolean(onToggleAspectRatioLock);
  const lockHintText = aspectRatioLocked
    ? 'Manual aspect ratio is locked — JSON blueprint reloads will not overwrite your selection.'
    : detectedJsonAspectRatio && detectedJsonAspectRatio !== aspectRatio
      ? `Manual selection active (${aspectRatio}); JSON specifies ${detectedJsonAspectRatio}.`
      : hasLoadedBlueprint
        ? 'Unlocked — loading a new JSON blueprint may auto-sync its format aspect ratio.'
        : 'Lock your aspect ratio so imported JSON blueprints keep this format.';

  return (
    <div
      data-testid={`unified-export-settings-${variant}`}
      className={
        variant === 'simple'
          ? 'mt-3.5 grid grid-cols-1 gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/80 p-3 md:grid-cols-3'
          : 'grid grid-cols-1 gap-3 md:grid-cols-3'
      }
    >
      {/* 1) Aspect Ratio + JSON Aspect Lock Toggle */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[11px] font-medium text-zinc-300">Aspect Ratio</span>
          {showLockButton && (
            <button
              type="button"
              disabled={disabled}
              data-testid={`aspect-lock-toggle-${variant}`}
              aria-pressed={aspectRatioLocked}
              title={lockHintText}
              onClick={() => onToggleAspectRatioLock?.()}
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-60 ${
                aspectRatioLocked
                  ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
              }`}
            >
              {aspectRatioLocked ? (
                <Lock className="h-2.5 w-2.5" />
              ) : (
                <Unlock className="h-2.5 w-2.5" />
              )}
              <span>{aspectRatioLocked ? 'Locked' : hasLoadedBlueprint ? 'JSON Auto' : 'Unlocked'}</span>
            </button>
          )}
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {ASPECT_OPTIONS.map((opt) => {
            const active = !hasCustomPresetOverride && aspectRatio === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                data-testid={`aspect-btn-${variant}-${opt.value.replace(':', 'x')}`}
                onClick={() => {
                  onClearCustomPreset?.();
                  onChangeAspectRatio(opt.value);
                }}
                className={`flex min-h-[38px] flex-col items-center justify-center rounded-xl border px-1 py-1 text-center transition-colors disabled:opacity-60 ${
                  active
                    ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-200'
                    : 'border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <span className="text-[11px] font-semibold leading-tight">{opt.label}</span>
                <span className="text-[9px] text-zinc-400">{opt.sub}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2) Resolution (1080p FHD / 720p HD / 480p Draft) */}
      <div className="space-y-1.5">
        <span className="block text-[11px] font-medium text-zinc-300">Resolution</span>
        <div className="grid grid-cols-3 gap-1.5">
          {RESOLUTION_OPTIONS.map((opt) => {
            const active = !hasCustomPresetOverride && resolution === opt.value;
            const d = resolveBrowserExportDimensions(aspectRatio, opt.value, fps);
            return (
              <button
                key={opt.value}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                data-testid={`resolution-btn-${variant}-${opt.value}`}
                onClick={() => {
                  onClearCustomPreset?.();
                  onChangeResolution(opt.value);
                }}
                className={`flex min-h-[38px] flex-col items-center justify-center rounded-xl border px-1.5 py-1 text-center transition-colors disabled:opacity-60 ${
                  active
                    ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-200'
                    : 'border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <span className="text-[10.5px] font-semibold leading-tight">{opt.label}</span>
                <span className="font-mono text-[9px] text-zinc-400">
                  {d.width}×{d.height}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3) Frame Rate (24 / 30 / 60 fps) */}
      <div className="space-y-1.5">
        <span className="block text-[11px] font-medium text-zinc-300">Frame Rate (FPS)</span>
        <div className="grid grid-cols-3 gap-1.5">
          {FPS_OPTIONS.map((opt) => {
            const active = !hasCustomPresetOverride && fps === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                data-testid={`fps-btn-${variant}-${opt.value}`}
                onClick={() => {
                  onClearCustomPreset?.();
                  onChangeFps(opt.value);
                }}
                className={`flex min-h-[38px] flex-col items-center justify-center rounded-xl border px-1.5 py-1 text-center transition-colors disabled:opacity-60 ${
                  active
                    ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-200'
                    : 'border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <span className="text-[11px] font-semibold leading-tight">{opt.value} fps</span>
                <span className="text-[9px] text-zinc-400">{opt.sub}</span>
              </button>
            );
          })}
        </div>
        {fps === 60 && (
          <p className="text-[10px] text-zinc-500">
            60 fps locked · auto-tunes resolution &amp; bitrate on low-RAM phones
          </p>
        )}
      </div>
    </div>
  );
}
