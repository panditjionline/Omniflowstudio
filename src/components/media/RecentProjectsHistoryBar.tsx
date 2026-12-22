import { CheckCircle2, Clock, Copy, Download, Film, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CINEMA_VISUAL_STYLE_OPTIONS,
  detectVedicTopicPalette,
} from '../../services/cinemaMixEngine';
import {
  MAX_HISTORY_PROJECTS,
  Mp4StudioHistoryProject,
} from '../../services/mp4StudioSessionStore';

interface RecentProjectsHistoryBarProps {
  projects: Mp4StudioHistoryProject[];
  activeSessionId: string;
  disabled?: boolean;
  onRestoreProject: (project: Mp4StudioHistoryProject) => void;
  onDuplicateSettings: (project: Mp4StudioHistoryProject) => void;
  onDownloadProjectMp4: (project: Mp4StudioHistoryProject) => void;
  onDeleteProject: (projectId: string) => void;
}

function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function shortVisualModeBadge(mode: Mp4StudioHistoryProject['visualStyleMode']): string {
  const found = CINEMA_VISUAL_STYLE_OPTIONS.find((o) => o.id === mode);
  if (!found) return 'Auto Mix';
  if (mode === 'auto_cinema_mix') return 'Auto Mix';
  if (mode === 'vedic_vector') return 'Mode A';
  if (mode === 'ai_cinematic') return 'Mode B';
  if (mode === 'hybrid_kundli') return 'Mode C';
  if (mode === 'digital_human_3d') return 'Mode E · 3D';
  return 'Mode D';
}

export function RecentProjectsHistoryBar({
  projects,
  activeSessionId,
  disabled = false,
  onRestoreProject,
  onDuplicateSettings,
  onDownloadProjectMp4,
  onDeleteProject,
}: RecentProjectsHistoryBarProps) {
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});

  // Build & cleanly revoke object URLs for Shot 1 thumbnail blobs
  const blobSig = useMemo(
    () => projects.map((p) => `${p.id}:${p.updatedAt}:${p.thumbnailBlob?.size || 0}`).join('|'),
    [projects],
  );

  useEffect(() => {
    const created: Record<string, string> = {};
    for (const p of projects) {
      if (p.thumbnailBlob && p.thumbnailBlob.size > 0) {
        created[p.id] = URL.createObjectURL(p.thumbnailBlob);
      }
    }
    setThumbUrls(created);
    return () => {
      Object.values(created).forEach((u) => {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blobSig]);

  return (
    <div className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3 sm:p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="h-3.5 w-3.5 text-amber-400" />
          <h3 className="text-xs font-semibold text-white">
            Recent {MAX_HISTORY_PROJECTS} Projects
          </h3>
          <span className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
            {projects.length}/{MAX_HISTORY_PROJECTS} saved
          </span>
        </div>
        <span className="text-[10.5px] text-zinc-400">
          1-tap full restore · auto-pruned for mobile RAM &amp; storage
        </span>
      </div>

      {projects.length === 0 ? (
        <div className="flex items-center gap-2 rounded-xl border border-dashed border-zinc-800 bg-zinc-950/60 px-3 py-2.5 text-[11px] text-zinc-400">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-400/80" />
          <span>
            Your last {MAX_HISTORY_PROJECTS} generated or rendered video projects (with audio,
            settings &amp; MP4 cache) will appear here automatically.
          </span>
        </div>
      ) : (
        <div className="flex gap-2.5 overflow-x-auto pb-1">
          {projects.map((proj) => {
            const isActive = proj.id === activeSessionId;
            const thumbUrl = thumbUrls[proj.id];
            const palette = detectVedicTopicPalette(`${proj.coverTitle} ${proj.topicInput}`);
            const hasMp4 = Boolean(proj.renderedMp4Blob && proj.renderedMp4Blob.size > 0);
            const hasAudio = Boolean(
              (proj.generatedMasterAudioBlob && proj.generatedMasterAudioBlob.size > 0) ||
                (proj.uploadedMasterAudioBlob && proj.uploadedMasterAudioBlob.size > 0),
            );

            return (
              <div
                key={proj.id}
                className={`flex w-[228px] shrink-0 flex-col justify-between gap-2 rounded-xl border p-2 transition-colors ${
                  isActive
                    ? 'border-emerald-500/65 bg-emerald-500/10 shadow-sm'
                    : 'border-zinc-800 bg-zinc-950/90 hover:border-zinc-700'
                }`}
              >
                {/* Clickable Restore Area */}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onRestoreProject(proj)}
                  title="Restore full project (settings, storyboard, AI scenes & voiceover)"
                  className="group flex items-start gap-2.5 text-left disabled:opacity-55"
                >
                  {/* Shot 1 Thumbnail Preview */}
                  <div
                    className="relative flex h-[62px] w-[46px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-zinc-700/80"
                    style={{
                      background: `radial-gradient(circle at 50% 40%, ${palette.bgMid}, ${palette.bgTop})`,
                    }}
                  >
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={proj.coverTitle}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : (
                      <Film className="h-4 w-4 text-amber-300/85" />
                    )}
                    {hasMp4 && (
                      <span
                        title="Cached MP4 ready for instant download"
                        className="absolute right-0.5 bottom-0.5 rounded bg-emerald-500/90 px-1 py-[1px] text-[8px] font-bold text-zinc-950"
                      >
                        MP4
                      </span>
                    )}
                  </div>

                  {/* Golden Cover Title + Meta */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[11px] font-bold text-amber-200">
                        {proj.coverTitle || proj.topicInput || 'Untitled Video'}
                      </span>
                      {isActive && (
                        <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      <span className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-[1px] font-mono text-[9.5px] font-semibold text-amber-200">
                        {proj.resolution} • {shortVisualModeBadge(proj.visualStyleMode)}
                      </span>
                      {hasAudio && (
                        <span className="rounded border border-sky-500/30 bg-sky-500/10 px-1 py-[1px] text-[9px] font-medium text-sky-200">
                          Voice ✓
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1 text-[9.5px] text-zinc-400">
                      <span className="truncate">
                        {proj.sceneCount} shots · {proj.aspectRatio}
                      </span>
                      <span className="shrink-0">{formatRelativeTime(proj.updatedAt)}</span>
                    </div>
                  </div>
                </button>

                {/* Quick Card Actions */}
                <div className="flex items-center gap-1 border-t border-zinc-800/80 pt-1.5">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onDuplicateSettings(proj)}
                    title="Copy Resolution, Visual Style, Brand, BGM & Voice into a fresh blank storyboard"
                    className="inline-flex min-h-[26px] flex-1 items-center justify-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-900 px-1.5 text-[10px] font-medium text-zinc-200 transition-colors hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-45"
                  >
                    <Copy className="h-2.5 w-2.5 shrink-0" />
                    <span className="truncate">Duplicate</span>
                  </button>

                  {hasMp4 && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onDownloadProjectMp4(proj)}
                      title="Download cached MP4 directly without re-encoding"
                      className="inline-flex min-h-[26px] items-center justify-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2 text-[10px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:opacity-45"
                    >
                      <Download className="h-2.5 w-2.5 shrink-0" />
                      <span>Save MP4</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onDeleteProject(proj.id)}
                    title="Delete project from history"
                    aria-label={`Delete ${proj.coverTitle}`}
                    className="inline-flex min-h-[26px] w-[26px] shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 transition-colors hover:border-rose-500/45 hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-45"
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
