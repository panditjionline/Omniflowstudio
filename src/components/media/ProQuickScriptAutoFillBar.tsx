import {
  AlertTriangle,
  FileAudio,
  Loader2,
  Lock,
  Play,
  Sparkles,
  Square,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { ChangeEvent, useRef } from 'react';

interface ProQuickScriptAutoFillBarProps {
  scriptText: string;
  onChangeScriptText: (val: string) => void;
  uploadedAudioName: string | null;
  uploadedAudioDurationSec: number | null;
  uploadedAudioPlaying: boolean;
  uploadedAudioError: string | null;
  onUploadAudioFile: (file: File) => void;
  onTogglePreviewUploadedAudio: () => void;
  onClearUploadedAudio: () => void;
  hasActiveGeminiKey: boolean;
  isBuilding: boolean;
  buildProgressText: string | null;
  activeBrandFormatLabel: string;
  isStyleLocked: boolean;
  onBuildStoryboardAndSyncAudio: () => void;
}

function formatDurationMmSs(sec: number | null): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.round(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function ProQuickScriptAutoFillBar({
  scriptText,
  onChangeScriptText,
  uploadedAudioName,
  uploadedAudioDurationSec,
  uploadedAudioPlaying,
  uploadedAudioError,
  onUploadAudioFile,
  onTogglePreviewUploadedAudio,
  onClearUploadedAudio,
  hasActiveGeminiKey,
  isBuilding,
  buildProgressText,
  activeBrandFormatLabel,
  isStyleLocked,
  onBuildStoryboardAndSyncAudio,
}: ProQuickScriptAutoFillBarProps) {
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      onUploadAudioFile(file);
    }
  };

  const hasAudio = Boolean(uploadedAudioName);
  const canBuild = Boolean(scriptText.trim()) && !isBuilding;

  return (
    <div className="space-y-3 rounded-2xl border border-amber-500/30 bg-zinc-900/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-300">
            <Zap className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">
              Quick Script &amp; Audio Auto-Fill
            </h3>
            <p className="text-[11px] text-zinc-400">
              Synced with Simple Mode · Splits your exact Hindi script verbatim, matches uploaded audio timing &amp; generates fresh 60fps scenes inside your Brand Format.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-medium">
          <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950/90 px-2.5 py-1 text-zinc-200">
            {isStyleLocked && <Lock className="h-3 w-3 text-amber-400" />}
            <span>{activeBrandFormatLabel}</span>
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 ${
              hasActiveGeminiKey
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-zinc-700 bg-zinc-950/80 text-zinc-400'
            }`}
          >
            <Sparkles className="h-3 w-3" />
            <span>
              {hasActiveGeminiKey
                ? 'Gemini AI 60fps Canvas Active'
                : '14 Keyword 4-Layer Scenes'}
            </span>
          </span>
        </div>
      </div>

      <div>
        <label
          htmlFor="pro-quick-verbatim-script"
          className="mb-1.5 block text-xs font-semibold text-zinc-200"
        >
          Paste Full Hindi Script (Verbatim)
        </label>
        <textarea
          id="pro-quick-verbatim-script"
          rows={3}
          value={scriptText}
          onChange={(e) => onChangeScriptText(e.target.value)}
          disabled={isBuilding}
          placeholder="अपनी पूरी हिंदी स्क्रिप्ट यहाँ पेस्ट करें... हर वाक्य के अर्थ के अनुसार नया 60fps एनीमेशन और सिंक कैप्शन अपने-आप बन जाएगा।"
          className="w-full resize-y rounded-xl border border-zinc-700/90 bg-zinc-950/90 px-3.5 py-2.5 text-sm leading-relaxed text-zinc-100 placeholder-zinc-500 outline-none transition-colors focus:border-amber-400/70 disabled:opacity-60"
        />
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            disabled={isBuilding}
            onClick={() => audioInputRef.current?.click()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-xs font-semibold text-zinc-100 transition-colors hover:border-amber-400/60 hover:bg-zinc-800 disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5 text-amber-300" />
            <span>
              {hasAudio ? '📁 Change Voiceover' : '📁 Upload Voiceover (.mp3/.wav)'}
            </span>
          </button>

          {hasAudio && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-100">
              <FileAudio className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
              <span className="max-w-[160px] truncate font-medium" title={uploadedAudioName || ''}>
                {uploadedAudioName}
              </span>
              {uploadedAudioDurationSec && uploadedAudioDurationSec > 0 && (
                <span className="rounded bg-emerald-950/80 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-200">
                  {formatDurationMmSs(uploadedAudioDurationSec)}
                </span>
              )}
              <button
                type="button"
                onClick={onTogglePreviewUploadedAudio}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30"
              >
                {uploadedAudioPlaying ? (
                  <>
                    <Square className="h-2.5 w-2.5 fill-current" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Play className="h-2.5 w-2.5 fill-current" />
                    <span>Preview</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onClearUploadedAudio}
                disabled={isBuilding}
                title="Remove uploaded voiceover"
                className="rounded-lg p-1 text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-40"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={!canBuild}
          onClick={onBuildStoryboardAndSyncAudio}
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 text-xs font-bold text-zinc-950 shadow-lg shadow-amber-500/15 transition-all hover:from-amber-400 hover:to-orange-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isBuilding ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{buildProgressText || 'Building Storyboard...'}</span>
            </>
          ) : (
            <>
              <Zap className="h-4 w-4 fill-current" />
              <span>Build Storyboard &amp; Sync Audio</span>
            </>
          )}
        </button>
      </div>

      {uploadedAudioError && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{uploadedAudioError}</span>
        </div>
      )}
    </div>
  );
}
