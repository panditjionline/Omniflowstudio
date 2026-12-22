import {
  AlertTriangle,
  AudioLines,
  CheckCircle2,
  Film,
  Loader2,
  Mic,
  Music,
  Trash2,
  Upload,
  VolumeX,
} from 'lucide-react';
import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  extractAudioFromVideoFile,
  ExtractedAudioMixMode,
  MAX_VIDEO_EXTRACT_MB,
  VideoAudioExtractionResult,
} from '../../services/videoToAudioExtractor';

interface VideoToAudioExtractorCardProps {
  extractedResult: VideoAudioExtractionResult | null;
  selectedMixMode: ExtractedAudioMixMode;
  onExtractedAudioReady: (
    result: VideoAudioExtractionResult,
    mode: ExtractedAudioMixMode,
  ) => void;
  onChangeMixMode: (mode: ExtractedAudioMixMode) => void;
  onClearExtractedAudio: () => void;
  disabled?: boolean;
}

export function VideoToAudioExtractorCard({
  extractedResult,
  selectedMixMode,
  onExtractedAudioReady,
  onChangeMixMode,
  onClearExtractedAudio,
  disabled = false,
}: VideoToAudioExtractorCardProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  const previewUrl = useMemo(() => {
    if (!extractedResult?.wavBlob) return null;
    return URL.createObjectURL(extractedResult.wavBlob);
  }, [extractedResult?.wavBlob]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleVideoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setExtracting(true);
    setProgressPct(5);
    setProgressLabel(`Preparing ${file.name}...`);

    try {
      const result = await extractAudioFromVideoFile(file, (pct, label) => {
        setProgressPct(pct);
        setProgressLabel(label);
      });
      onExtractedAudioReady(result, result.detectedMode);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not extract audio from this video file.',
      );
    } finally {
      setExtracting(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-sky-500/35 bg-zinc-950/85 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-500/40 bg-sky-500/15 text-sky-300">
            <Film className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-white">
                Browser-Native Video-to-Audio Extractor
              </span>
              <span className="rounded border border-sky-500/35 bg-sky-500/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-sky-300">
                Web Audio API · .MP4 / .MOV
              </span>
            </div>
            <p className="mt-0.5 text-[10.5px] text-zinc-400">
              Extract audio locally from any .mp4 or .mov clip (up to {MAX_VIDEO_EXTRACT_MB} MB) —
              auto-detects existing background music so two tracks never clash.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            ref={inputRef}
            type="file"
            accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm"
            onChange={(e) => void handleVideoFileChange(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={disabled || extracting}
            onClick={() => inputRef.current?.click()}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-sky-500 px-3 text-[11px] font-bold text-zinc-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {extracting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            <span>
              {extracting
                ? 'Extracting...'
                : extractedResult
                  ? 'Extract Another Clip'
                  : 'Upload .MP4 / .MOV Clip'}
            </span>
          </button>

          {extractedResult && !extracting && (
            <button
              type="button"
              onClick={onClearExtractedAudio}
              title="Remove extracted video audio"
              className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Live Extraction Progress */}
      {extracting && (
        <div className="space-y-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5">
          <div className="flex items-center justify-between text-[10.5px] text-sky-200">
            <span className="truncate">{progressLabel || 'Decoding audio locally...'}</span>
            <span className="font-mono font-semibold">{progressPct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full bg-sky-400 transition-all duration-150"
              style={{ width: `${Math.max(4, Math.min(100, progressPct))}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-[11px] text-rose-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Extracted Audio Result + Mini Waveform + 2 Clear Modes */}
      {extractedResult && !extracting && (
        <div className="space-y-2.5 rounded-lg border border-zinc-800 bg-zinc-900/80 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-white">
                  {extractedResult.sourceFileName} → {extractedResult.fileName}
                </div>
                <div className="text-[10px] text-zinc-400">
                  {extractedResult.durationSec.toFixed(1)}s ·{' '}
                  {(extractedResult.sampleRate / 1000).toFixed(1)} kHz ·{' '}
                  {extractedResult.channels === 2 ? 'Stereo' : 'Mono'} PCM WAV ·{' '}
                  {(extractedResult.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                </div>
              </div>
            </div>
            <span
              className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                extractedResult.hasContinuousMusicBed
                  ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                  : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
              }`}
            >
              {extractedResult.hasContinuousMusicBed
                ? 'Music Bed Detected'
                : 'Clean Voiceover Detected'}
            </span>
          </div>

          {/* 48-Bar Mini Waveform Preview */}
          <div
            className="flex h-10 items-end gap-[2px] rounded-lg border border-zinc-800/90 bg-zinc-950 px-2 py-1.5"
            aria-label="Extracted audio waveform preview"
          >
            {extractedResult.waveformPeaks.map((peak, idx) => (
              <div
                key={idx}
                className={`flex-1 rounded-sm transition-all ${
                  selectedMixMode === 'full_mix' ? 'bg-amber-400/80' : 'bg-emerald-400/80'
                }`}
                style={{ height: `${Math.max(10, Math.round(peak * 100))}%` }}
              />
            ))}
          </div>

          {/* Smart Detection Hint */}
          <div
            className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[10.5px] leading-relaxed ${
              selectedMixMode === 'full_mix'
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-100'
                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100'
            }`}
          >
            <AudioLines className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {selectedMixMode === 'full_mix'
                ? `${extractedResult.confidenceReason} Master BGM is OFF so your original clip audio plays cleanly without clashing music.`
                : 'Raw Voiceover + Omni BGM active — Omni BGM is ON with automatic voiceover ducking under speech.'}
            </span>
          </div>

          {/* Two Clear Extracted Audio Modes */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onChangeMixMode('full_mix')}
              className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                selectedMixMode === 'full_mix'
                  ? 'border-amber-400/70 bg-amber-500/15 text-white'
                  : 'border-zinc-800 bg-zinc-950/75 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              <VolumeX
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  selectedMixMode === 'full_mix' ? 'text-amber-300' : 'text-zinc-500'
                }`}
              />
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11.5px] font-semibold">
                    Full Mix / Original Audio
                  </span>
                  {extractedResult.hasContinuousMusicBed && (
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                      Auto-Selected
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[10px] text-zinc-400">
                  Sets Master BGM: OFF automatically to prevent two music tracks clashing.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onChangeMixMode('raw_voiceover')}
              className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                selectedMixMode === 'raw_voiceover'
                  ? 'border-emerald-400/70 bg-emerald-500/15 text-white'
                  : 'border-zinc-800 bg-zinc-950/75 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              <div className="mt-0.5 flex shrink-0 items-center gap-0.5">
                <Mic
                  className={`h-3.5 w-3.5 ${
                    selectedMixMode === 'raw_voiceover' ? 'text-emerald-300' : 'text-zinc-500'
                  }`}
                />
                <Music
                  className={`h-3 w-3 ${
                    selectedMixMode === 'raw_voiceover' ? 'text-emerald-300' : 'text-zinc-500'
                  }`}
                />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11.5px] font-semibold">
                    Raw Voiceover + Omni BGM
                  </span>
                  {!extractedResult.hasContinuousMusicBed && (
                    <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-200">
                      Recommended
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[10px] text-zinc-400">
                  Keeps Omni BGM ON with automatic voiceover ducking under speech.
                </p>
              </div>
            </button>
          </div>

          {previewUrl && <audio controls src={previewUrl} className="h-9 w-full" />}
        </div>
      )}
    </div>
  );
}
