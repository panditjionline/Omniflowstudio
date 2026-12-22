import {
  AlertTriangle,
  Check,
  CheckCircle2,
  FolderOpen,
  Loader2,
  Music2,
  Play,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { VisualPresetId } from '../../data/creatorPresets';
import {
  BatchImportProgress,
  BGM_LIBRARY_MOODS,
  BgmLibraryMoodTag,
  BgmLibraryTrack,
  deleteBgmLibraryTrack,
  getBgmMoodMeta,
  importMediaBatchToBgmLibrary,
  pickSmartLibraryTrackForContext,
  updateBgmLibraryTrackMeta,
} from '../../services/bgmLibraryStore';
import { globalMediaManager } from '../../services/globalMediaManager';
import { BrowserMotionThemeId } from '../../services/motionThemes';

export interface SmartBgmLibraryPanelProps {
  tracks: BgmLibraryTrack[];
  smartAutoSelect: boolean;
  onToggleSmartAutoSelect: (enabled: boolean) => void;
  selectedTrackId: string | null;
  onSelectManualTrack: (track: BgmLibraryTrack) => void;
  onLibraryChanged: () => void;
  bgmDisabledVoiceOnly: boolean;
  visualPreset: VisualPresetId;
  motionTheme: BrowserMotionThemeId;
  narrationText: string;
  topic: string;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function SmartBgmLibraryPanel({
  tracks,
  smartAutoSelect,
  onToggleSmartAutoSelect,
  selectedTrackId,
  onSelectManualTrack,
  onLibraryChanged,
  bgmDisabledVoiceOnly,
  visualPreset,
  motionTheme,
  narrationText,
  topic,
}: SmartBgmLibraryPanelProps) {
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<BatchImportProgress | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'instrumental' | BgmLibraryMoodTag>('all');

  const importAbortRef = useRef<AbortController | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const unregisterMediaRef = useRef<(() => void) | null>(null);
  const panelContainerRef = useRef<HTMLDivElement | null>(null);

  const stopPreview = () => {
    if (unregisterMediaRef.current) {
      unregisterMediaRef.current();
      unregisterMediaRef.current = null;
    }
    if (audioElRef.current) {
      try {
        audioElRef.current.pause();
        audioElRef.current.src = '';
      } catch {
        // ignore
      }
      audioElRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setPreviewTrackId(null);
  };

  useEffect(() => {
    return () => {
      importAbortRef.current?.abort();
      if (unregisterMediaRef.current) {
        unregisterMediaRef.current();
        unregisterMediaRef.current = null;
      }
      if (audioElRef.current) {
        try {
          audioElRef.current.pause();
        } catch {
          // ignore
        }
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
    };
  }, []);

  const instrumentalCount = useMemo(
    () => tracks.filter((t) => !t.containsVocals).length,
    [tracks],
  );
  const vocalCount = tracks.length - instrumentalCount;

  const autoMatched = useMemo(
    () =>
      pickSmartLibraryTrackForContext(tracks, {
        visualPreset,
        motionTheme,
        narrationText,
        topic,
      }),
    [tracks, visualPreset, motionTheme, narrationText, topic],
  );

  const visibleTracks = useMemo(() => {
    if (filterMode === 'all') return tracks;
    if (filterMode === 'instrumental') return tracks.filter((t) => !t.containsVocals);
    return tracks.filter((t) => t.mood === filterMode);
  }, [tracks, filterMode]);

  const handleBatchInputChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    const files = fileList ? Array.from(fileList) : [];
    e.target.value = '';
    if (files.length === 0 || importing) return;

    stopPreview();
    setImporting(true);
    setImportError(null);
    setImportNotice(null);

    const ctrl = new AbortController();
    importAbortRef.current = ctrl;

    try {
      const summary = await importMediaBatchToBgmLibrary({
        files,
        signal: ctrl.signal,
        onProgress: (info) => setImportProgress(info),
      });

      onLibraryChanged();

      if (summary.imported.length > 0) {
        const instAdded = summary.imported.length - summary.vocalFlaggedCount;
        const vocalNote =
          summary.vocalFlaggedCount > 0
            ? ` · ${summary.vocalFlaggedCount} flagged ⚠️ Contains Vocals (auto-skipped)`
            : '';
        const failNote =
          summary.failed.length > 0 ? ` · ${summary.failed.length} skipped` : '';
        setImportNotice(
          `Imported ${summary.imported.length}/${files.length} track(s) to IndexedDB (${instAdded} instrumental${vocalNote}${failNote}).`,
        );
      } else if (summary.failed.length > 0) {
        setImportError(
          `Could not import ${summary.failed.length} file(s): ${summary.failed[0].fileName} (${summary.failed[0].reason}).`,
        );
      }
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Batch import failed while decoding media.',
      );
    } finally {
      setImporting(false);
      setImportProgress(null);
      importAbortRef.current = null;
    }
  };

  const handleTogglePreview = (track: BgmLibraryTrack) => {
    if (previewTrackId === track.id) {
      stopPreview();
      return;
    }
    stopPreview();
    try {
      const url = URL.createObjectURL(track.blob);
      const audio = new Audio(url);
      audio.volume = 0.85;
      audio.onended = () => stopPreview();
      audio.onerror = () => stopPreview();
      audioUrlRef.current = url;
      audioElRef.current = audio;
      unregisterMediaRef.current = globalMediaManager.register(audio, {
        observeElement: panelContainerRef.current,
        onAutoPause: () => {
          setPreviewTrackId(null);
        },
      });
      globalMediaManager.notifyPlay(audio);
      setPreviewTrackId(track.id);
      void audio.play().catch(() => {
        stopPreview();
      });
    } catch {
      stopPreview();
    }
  };

  const handleCycleMood = async (track: BgmLibraryTrack) => {
    const idx = BGM_LIBRARY_MOODS.findIndex((m) => m.id === track.mood);
    const nextMood = BGM_LIBRARY_MOODS[(idx + 1) % BGM_LIBRARY_MOODS.length].id;
    await updateBgmLibraryTrackMeta(track.id, { mood: nextMood });
    onLibraryChanged();
  };

  const handleToggleVocalFlag = async (track: BgmLibraryTrack) => {
    await updateBgmLibraryTrackMeta(track.id, { containsVocals: !track.containsVocals });
    onLibraryChanged();
  };

  const handleDelete = async (track: BgmLibraryTrack) => {
    if (previewTrackId === track.id) stopPreview();
    await deleteBgmLibraryTrack(track.id);
    onLibraryChanged();
  };

  const stageLabel =
    importProgress?.stage === 'fallback_capture'
      ? 'Hidden video audio capture'
      : importProgress?.stage === 'analyzing'
        ? 'Detecting mood & vocals'
        : importProgress?.stage === 'saving'
          ? 'Saving to IndexedDB'
          : 'Decoding audio track';

  return (
    <div
      ref={panelContainerRef}
      className="space-y-2.5 rounded-xl border border-emerald-500/25 bg-zinc-900/65 p-3"
    >
      {/* Header Row: Title + Smart Auto-Select Toggle + Batch Import Button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Music2 className="h-3.5 w-3.5 text-emerald-400" />
          <span className="text-[11.5px] font-semibold text-white">
            Smart MP4-to-BGM Library (IndexedDB)
          </span>
          {tracks.length > 0 && (
            <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[9.5px] font-medium text-zinc-300">
              {tracks.length} saved · {instrumentalCount} instrumental
              {vocalCount > 0 ? ` · ${vocalCount} vocal` : ''}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Smart Auto-Select BGM Toggle */}
          <button
            type="button"
            onClick={() => onToggleSmartAutoSelect(!smartAutoSelect)}
            className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border px-2.5 text-[10.5px] font-semibold transition-colors ${
              smartAutoSelect && !bgmDisabledVoiceOnly
                ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-100'
                : 'border-zinc-700 bg-zinc-950 text-zinc-400 hover:border-zinc-600'
            }`}
            title="Automatically picks a matching instrumental track from your library, skips vocal tracks, and loops with 1.5s crossfade at ~16-18% under voiceover"
          >
            <Sparkles className="h-3 w-3" />
            <span>
              Smart Auto-Select BGM: {smartAutoSelect ? 'ON' : 'OFF'}
            </span>
          </button>

          {/* Batch MP4 / Audio Import Input */}
          <label
            className={`inline-flex min-h-[30px] cursor-pointer items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/15 px-2.5 text-[10.5px] font-semibold text-amber-100 transition-colors hover:bg-amber-500/25 ${
              importing ? 'pointer-events-none opacity-60' : ''
            }`}
          >
            {importing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FolderOpen className="h-3.5 w-3.5" />
            )}
            <span>📂 Import MP4 / Audio BGM Batch</span>
            <input
              type="file"
              accept="video/mp4,video/webm,audio/*"
              multiple
              disabled={importing}
              onChange={handleBatchInputChange}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Live Batch Import Progress */}
      {importing && importProgress && (
        <div className="space-y-1.5 rounded-lg border border-amber-500/35 bg-zinc-950/90 p-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="flex min-w-0 items-center gap-1.5 font-medium text-amber-200">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              <span className="truncate">
                Importing {importProgress.currentIndex}/{importProgress.total}... ({stageLabel}:{' '}
                {importProgress.fileName})
              </span>
            </span>
            <button
              type="button"
              onClick={() => importAbortRef.current?.abort()}
              className="shrink-0 rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/25"
            >
              Stop
            </button>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-150"
              style={{
                width: `${Math.max(
                  4,
                  Math.round((importProgress.currentIndex / Math.max(1, importProgress.total)) * 100),
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Import Feedback Notices */}
      {importNotice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[10.5px] text-emerald-200">
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>{importNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setImportNotice(null)}
            className="text-emerald-300 hover:text-white"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
      {importError && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-[10.5px] text-rose-200">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span>{importError}</span>
          </span>
          <button
            type="button"
            onClick={() => setImportError(null)}
            className="text-rose-300 hover:text-white"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Smart Auto-Select Status Banner */}
      {tracks.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/80 px-2.5 py-1.5 text-[10.5px]">
          {bgmDisabledVoiceOnly ? (
            <span className="text-amber-200">
              Voice Only is active — library BGM will stay muted until BGM is re-enabled.
            </span>
          ) : smartAutoSelect ? (
            autoMatched ? (
              <span className="text-zinc-300">
                <strong className="text-emerald-300">Auto-Matched:</strong>{' '}
                <span className="font-medium text-white">{autoMatched.track.name}</span>{' '}
                <span className="text-zinc-400">
                  ({getBgmMoodMeta(autoMatched.track.mood).label} · 1.5s crossfade loop @ ~16–18%
                  under voice · skips vocals)
                </span>
              </span>
            ) : (
              <span className="text-amber-300">
                All saved tracks are flagged ⚠️ Contains Vocals — falling back to built-in
                instrumental BGM. Tap a vocal badge to override if a track is instrumental.
              </span>
            )
          ) : (
            <span className="text-zinc-400">
              Smart Auto-Select is OFF — tap <strong className="text-zinc-200">Use</strong> on any
              saved track below or pick a built-in mood above.
            </span>
          )}
        </div>
      )}

      {/* Optional Mood Filter Bar when user has 4+ tracks */}
      {tracks.length >= 4 && (
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'all', label: `All (${tracks.length})` },
              { id: 'instrumental', label: `Instrumental (${instrumentalCount})` },
              ...BGM_LIBRARY_MOODS.map((m) => ({ id: m.id, label: m.label })),
            ] as Array<{ id: 'all' | 'instrumental' | BgmLibraryMoodTag; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id)}
              className={`rounded-md border px-2 py-0.5 text-[9.5px] font-medium transition-colors ${
                filterMode === f.id
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-100'
                  : 'border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:border-zinc-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {/* Saved BGM Library List */}
      {tracks.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-700/80 bg-zinc-950/50 px-3 py-3 text-[10.5px] text-zinc-400">
          Select multiple <strong className="text-zinc-200">.mp4</strong> music videos or audio
          files from your phone using{' '}
          <strong className="text-amber-200">📂 Import MP4 / Audio BGM Batch</strong>. Audio tracks
          are extracted locally in your browser, auto-tagged by mood (Calm Flute, Cosmic Mystery,
          Editorial Panchang, Dramatic 2D), vocal-checked, and saved permanently in IndexedDB.
        </div>
      ) : (
        <div className="max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
          {visibleTracks.map((track) => {
            const moodMeta = getBgmMoodMeta(track.mood);
            const isPreviewing = previewTrackId === track.id;
            const isAutoPicked =
              !bgmDisabledVoiceOnly &&
              smartAutoSelect &&
              autoMatched?.track.id === track.id;
            const isManualPinned =
              !bgmDisabledVoiceOnly && !smartAutoSelect && selectedTrackId === track.id;

            return (
              <div
                key={track.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 transition-colors ${
                  isAutoPicked || isManualPinned
                    ? 'border-emerald-500/50 bg-emerald-500/10'
                    : track.containsVocals
                      ? 'border-amber-500/25 bg-zinc-950/70'
                      : 'border-zinc-800/90 bg-zinc-950/70'
                }`}
              >
                {/* Left: Preview + Track Info + Mood / Vocal Badges */}
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleTogglePreview(track)}
                    aria-label={isPreviewing ? 'Stop preview' : 'Preview track'}
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors ${
                      isPreviewing
                        ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-200'
                    }`}
                  >
                    {isPreviewing ? (
                      <Square className="h-3 w-3 fill-current" />
                    ) : (
                      <Play className="h-3 w-3 fill-current" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[11px] font-semibold text-zinc-100">
                        {track.name}
                      </span>
                      <span className="font-mono text-[9.5px] text-zinc-500">
                        {formatDuration(track.durationSec)} · {formatSize(track.sizeBytes)}
                      </span>
                      {track.sourceType === 'mp4_video' && (
                        <span className="rounded bg-zinc-800 px-1 py-0.2 text-[9px] text-zinc-400">
                          MP4 Audio
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {/* Clickable Mood Tag (cycles through the 4 moods) */}
                      <button
                        type="button"
                        onClick={() => void handleCycleMood(track)}
                        title="Tap to change mood tag"
                        className={`rounded border px-1.5 py-0.5 text-[9.5px] font-semibold transition-opacity hover:opacity-85 ${moodMeta.badgeClass}`}
                      >
                        {moodMeta.label}
                      </button>

                      {/* Vocal Warning Badge (clickable to toggle override) */}
                      {track.containsVocals ? (
                        <button
                          type="button"
                          onClick={() => void handleToggleVocalFlag(track)}
                          title={`${track.vocalReason || 'Detected singing/vocals'} — skipped during Smart Auto-Select. Tap to mark as instrumental.`}
                          className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-amber-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-200 hover:bg-amber-500/25"
                        >
                          <span>⚠️ Contains Vocals</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleToggleVocalFlag(track)}
                          title="Clean instrumental (eligible for Smart Auto-Select). Tap to flag if track has singing."
                          className="rounded border border-zinc-800 bg-zinc-900/90 px-1.5 py-0.5 text-[9px] text-zinc-400 hover:border-amber-500/40 hover:text-amber-200"
                        >
                          Instrumental
                        </button>
                      )}

                      {isAutoPicked && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                          Active Auto-Pick
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: Manual Use + Delete */}
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onSelectManualTrack(track)}
                    className={`inline-flex min-h-[26px] items-center gap-1 rounded-md border px-2 text-[10px] font-semibold transition-colors ${
                      isManualPinned
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-100'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-emerald-500/45 hover:text-white'
                    }`}
                    title="Use this track specifically (turns off Smart Auto-Select)"
                  >
                    {isManualPinned && <Check className="h-3 w-3" />}
                    <span>{isManualPinned ? 'Pinned' : 'Use'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(track)}
                    aria-label={`Delete ${track.name}`}
                    className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-400 transition-colors hover:border-rose-500/45 hover:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
