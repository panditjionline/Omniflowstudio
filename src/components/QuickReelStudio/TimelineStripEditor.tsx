import React, { useMemo, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Braces,
  Copy,
  Film,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import {
  ALL_MOTION_PRESETS,
  ALL_TRANSITION_PRESETS,
  computeTimelineStripLayout,
  formatTimeMMSS,
  FRAMING_MODE_OPTIONS,
  MOTION_PRESET_LABELS,
  MOTION_PRESET_SHORT_LABELS,
  TRANSITION_PRESET_LABELS,
} from './reelEngine';
import {
  FramingMode,
  MotionPreset,
  ReelMediaClip,
  TimelineSegment,
  TransitionPreset,
} from './types';

interface TimelineStripEditorProps {
  clips: ReelMediaClip[];
  segments: TimelineSegment[];
  totalDurationSec: number;
  currentTimeSec: number;
  selectedClipId: string | null;
  onSelectClip: (clipId: string, seekStartSec: number) => void;
  onUpdateClip: (
    id: string,
    patch: Partial<
      Pick<
        ReelMediaClip,
        'durationSec' | 'motionPreset' | 'transitionToNext' | 'cardTitle' | 'framingMode'
      >
    >,
  ) => void;
  onMoveClip: (index: number, direction: -1 | 1) => void;
  onDuplicateClip: (id: string) => void;
  onRemoveClip: (id: string) => void;
  onSaveClipToLibrary?: (clip: ReelMediaClip) => void;
}

function MotionIcon({ preset }: { preset: MotionPreset }) {
  switch (preset) {
    case 'slow_zoom_in':
      return <Maximize2 className="h-3 w-3 shrink-0 text-emerald-300" />;
    case 'slow_zoom_out':
      return <Minimize2 className="h-3 w-3 shrink-0 text-sky-300" />;
    case 'gentle_pan_left':
    case 'gentle_pan_right':
      return <MoveHorizontal className="h-3 w-3 shrink-0 text-amber-300" />;
    case 'none':
      return <Square className="h-3 w-3 shrink-0 text-zinc-400" />;
  }
}

export const TimelineStripEditor: React.FC<TimelineStripEditorProps> = ({
  clips,
  segments,
  totalDurationSec,
  currentTimeSec,
  selectedClipId,
  onSelectClip,
  onUpdateClip,
  onMoveClip,
  onDuplicateClip,
  onRemoveClip,
  onSaveClipToLibrary,
}) => {
  const quickEditorRef = useRef<HTMLDivElement>(null);

  const layout = useMemo(
    () => computeTimelineStripLayout(segments, totalDurationSec, currentTimeSec),
    [segments, totalDurationSec, currentTimeSec],
  );

  const selectedIndex = clips.findIndex((c) => c.id === selectedClipId);
  const selectedClip = selectedIndex >= 0 ? clips[selectedIndex] : null;
  const isLastClip = selectedIndex >= 0 && selectedIndex === clips.length - 1;

  const handleTapBlock = (clipId: string, startSec: number) => {
    onSelectClip(clipId, startSec);
    requestAnimationFrame(() => {
      quickEditorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  if (clips.length === 0) {
    return null;
  }

  return (
    <div className="min-w-0 space-y-3 border-t border-zinc-800/80 pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-300">
          Visual Timeline ({clips.length} {clips.length === 1 ? 'clip' : 'clips'})
        </h3>
        <span className="font-mono text-xs text-zinc-400 tabular-nums">
          Total {formatTimeMMSS(totalDurationSec)}
        </span>
      </div>

      {/* Horizontal Scrollable Strip (contained cleanly within parent width) */}
      <div
        className="w-full max-w-full overflow-x-auto rounded-xl border border-zinc-800/90 bg-zinc-950 p-2"
        aria-label="Visual Horizontal Timeline"
      >
        <div
          className="relative flex items-stretch gap-1"
          style={{ width: `${Math.max(layout.totalWidthPx, 280)}px` }}
        >
          {segments.map((seg, idx) => {
            const block = layout.blocks[idx];
            const clip = seg.clip;
            const isSelected = clip.id === selectedClipId;
            const widthPx = block ? block.widthPx : 96;

            return (
              <button
                key={clip.id}
                type="button"
                onClick={() => handleTapBlock(clip.id, seg.startSec)}
                aria-label={`Select clip ${idx + 1}: ${clip.name} (${clip.durationSec}s)`}
                aria-pressed={isSelected}
                style={{ width: `${widthPx}px` }}
                className={`group relative flex h-20 shrink-0 flex-col justify-between overflow-hidden rounded-lg border p-1.5 text-left transition-colors touch-manipulation ${
                  isSelected
                    ? 'border-emerald-400 bg-emerald-500/15'
                    : 'border-zinc-800 bg-zinc-900/90 hover:border-zinc-700'
                }`}
              >
                {/* Background Thumbnail Preview */}
                {clip.kind === 'image' && clip.objectUrl && (
                  <img
                    src={clip.objectUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35 transition-opacity group-hover:opacity-45"
                  />
                )}
                {clip.kind === 'video' && clip.objectUrl && (
                  <video
                    src={clip.objectUrl}
                    muted
                    playsInline
                    preload="metadata"
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
                  />
                )}
                {clip.kind === 'json_scene' && (
                  clip.objectUrl || clip.jsonScene?.thumbnailDataUrl ? (
                    <img
                      src={clip.objectUrl || clip.jsonScene?.thumbnailDataUrl}
                      alt=""
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-40 transition-opacity group-hover:opacity-50"
                    />
                  ) : (
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-indigo-950/80 via-zinc-900/80 to-zinc-950" />
                  )
                )}
                {(clip.kind === 'intro_card' || clip.kind === 'outro_card') && (
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-emerald-950/70 via-zinc-900/80 to-zinc-950" />
                )}

                {/* Top Row: Clip # & Duration */}
                <div className="relative z-10 flex items-center justify-between gap-1 text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1 truncate text-zinc-100">
                    #{idx + 1}{' '}
                    {clip.kind === 'intro_card' ? (
                      'Intro'
                    ) : clip.kind === 'outro_card' ? (
                      'Outro'
                    ) : clip.kind === 'video' ? (
                      'Vid'
                    ) : clip.kind === 'json_scene' ? (
                      <span className="rounded bg-indigo-500/80 px-1 py-0.2 text-[9px] font-bold uppercase text-white">
                        JSON
                      </span>
                    ) : (
                      'Img'
                    )}
                  </span>
                  <span className="rounded bg-zinc-950/85 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300 tabular-nums">
                    {clip.durationSec}s
                  </span>
                </div>

                {/* Bottom Row: Motion Badge */}
                <div className="relative z-10 flex items-center gap-1 text-[10px] font-medium text-zinc-200">
                  {clip.kind === 'video' ? (
                    <Film className="h-3 w-3 shrink-0 text-emerald-300" />
                  ) : clip.kind === 'json_scene' ? (
                    <Braces className="h-3 w-3 shrink-0 text-indigo-300" />
                  ) : clip.kind === 'intro_card' || clip.kind === 'outro_card' ? (
                    <Sparkles className="h-3 w-3 shrink-0 text-emerald-300" />
                  ) : null}
                  <MotionIcon preset={clip.motionPreset} />
                  <span className="truncate">
                    {clip.kind === 'json_scene' && clip.motionPreset === 'none'
                      ? 'Scene Anim'
                      : MOTION_PRESET_SHORT_LABELS[clip.motionPreset]}
                  </span>
                </div>
              </button>
            );
          })}

          {/* Synced Visual Playhead Line */}
          <div
            aria-hidden="true"
            data-testid="timeline-playhead"
            className="pointer-events-none absolute top-0 bottom-0 z-20 w-0.5 bg-emerald-400"
            style={{ left: `${layout.playheadPx}px` }}
          >
            <div className="h-2.5 w-2.5 -translate-x-[4px] rounded-full bg-emerald-400" />
          </div>
        </div>
      </div>

      {/* Selected Clip Quick Editor */}
      {selectedClip && (
        <div
          ref={quickEditorRef}
          aria-label="Selected Clip Quick Editor"
          className="space-y-3 rounded-xl border border-emerald-500/40 bg-zinc-950/90 p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-zinc-100">
                Editing #{selectedIndex + 1}: {selectedClip.cardTitle || selectedClip.name}
              </p>
              <p className="text-xs text-zinc-400 tabular-nums">
                Clip {selectedClip.durationSec}s · Total Reel {totalDurationSec.toFixed(1)}s
              </p>
            </div>
          </div>

          {(selectedClip.kind === 'intro_card' || selectedClip.kind === 'outro_card') && (
            <label className="block space-y-1">
              <span className="text-xs text-zinc-400">
                {selectedClip.kind === 'intro_card' ? 'Intro Card Title' : 'Outro CTA Text'}
              </span>
              <input
                type="text"
                value={selectedClip.cardTitle || ''}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, { cardTitle: e.target.value })
                }
                aria-label="Selected virtual card title"
                className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              />
            </label>
          )}

          {/* Duration Slider */}
          <label className="block space-y-1">
            <div className="flex justify-between text-xs text-zinc-300 tabular-nums">
              <span>Clip Duration</span>
              <span className="font-mono text-emerald-300">
                {selectedClip.durationSec.toFixed(1)}s (Total {totalDurationSec.toFixed(1)}s)
              </span>
            </div>
            <input
              type="range"
              min={1.0}
              max={15.0}
              step={0.5}
              value={Math.min(15, Math.max(1, selectedClip.durationSec))}
              onChange={(e) =>
                onUpdateClip(selectedClip.id, { durationSec: Number(e.target.value) })
              }
              aria-label="Selected clip duration slider"
              className="h-2 w-full accent-emerald-500"
            />
          </label>

          {/* Motion, Transition & Per-Clip Framing Selectors */}
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs text-zinc-400">Motion Preset</span>
              <select
                value={selectedClip.motionPreset}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, {
                    motionPreset: e.target.value as MotionPreset,
                  })
                }
                aria-label="Selected clip motion preset"
                className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              >
                {ALL_MOTION_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {MOTION_PRESET_LABELS[preset]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-zinc-400">Transition to Next Clip</span>
              <select
                value={selectedClip.transitionToNext}
                disabled={isLastClip}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, {
                    transitionToNext: e.target.value as TransitionPreset,
                  })
                }
                aria-label="Selected clip transition to next clip"
                className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-sm text-zinc-100 disabled:opacity-50 focus:border-emerald-500 focus:outline-none"
              >
                {isLastClip ? (
                  <option value={selectedClip.transitionToNext}>End of Reel</option>
                ) : (
                  ALL_TRANSITION_PRESETS.map((tr) => (
                    <option key={tr} value={tr}>
                      {TRANSITION_PRESET_LABELS[tr]}
                    </option>
                  ))
                )}
              </select>
            </label>

            {(selectedClip.kind === 'image' || selectedClip.kind === 'video') && (
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs text-zinc-400">Framing Mode</span>
                <select
                  value={selectedClip.framingMode || 'cover'}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, {
                      framingMode: e.target.value as FramingMode,
                    })
                  }
                  aria-label="Selected clip framing mode"
                  className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
                >
                  {FRAMING_MODE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {/* Quick Actions */}
          <div
            className={`grid gap-1.5 pt-1 ${
              onSaveClipToLibrary ? 'grid-cols-5' : 'grid-cols-4'
            }`}
          >
            <button
              type="button"
              onClick={() => onMoveClip(selectedIndex, -1)}
              disabled={selectedIndex === 0}
              aria-label="Move selected clip left"
              className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 disabled:opacity-40 whitespace-nowrap touch-manipulation"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Move L</span>
            </button>

            <button
              type="button"
              onClick={() => onMoveClip(selectedIndex, 1)}
              disabled={isLastClip}
              aria-label="Move selected clip right"
              className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 disabled:opacity-40 whitespace-nowrap touch-manipulation"
            >
              <span className="hidden sm:inline">Move R</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onDuplicateClip(selectedClip.id)}
              aria-label="Duplicate selected clip"
              className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap touch-manipulation"
            >
              <Copy className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span className="hidden sm:inline">Duplicate</span>
            </button>

            {onSaveClipToLibrary && (
              <button
                type="button"
                onClick={() => onSaveClipToLibrary(selectedClip)}
                aria-label="Save selected clip to library"
                title="Save clip to Library"
                className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-2 text-xs font-medium text-indigo-200 transition-colors hover:bg-indigo-500/25 whitespace-nowrap touch-manipulation"
              >
                <BookmarkPlus className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Save Tpl</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onRemoveClip(selectedClip.id)}
              aria-label="Delete selected clip"
              className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 text-xs font-medium text-rose-400 transition-colors hover:bg-rose-500/15 whitespace-nowrap touch-manipulation"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Delete</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
