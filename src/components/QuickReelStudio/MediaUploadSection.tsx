import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Braces,
  ChevronDown,
  ChevronUp,
  Film,
  Image as ImageIcon,
  Music,
  RefreshCw,
  Stamp,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  discoverAvailableWorkspaceJsonSources,
  WorkspaceJsonSource,
} from './jsonSceneBridge';
import { formatTimeMMSS } from './reelEngine';
import { AudioMixConfig, ReelAudioTrack, ReelMediaClip, ReelWatermarkConfig, WatermarkPosition } from './types';

interface MediaUploadSectionProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  clips: ReelMediaClip[];
  totalDurationSec: number;
  onAddClips: (files: FileList) => void;
  onImportJsonScene: (
    rawJson: string,
    sourceLabel?: string,
  ) => { ok: boolean; error?: string; addedCount: number; blueprintTitle?: string };
  onMoveClip: (index: number, direction: -1 | 1) => void;
  onRemoveClip: (id: string) => void;
  voiceover: ReelAudioTrack | null;
  voiceoverVolume: number;
  onUploadVoiceover: (file: File) => void;
  onClearVoiceover: () => void;
  onChangeVoiceoverVolume: (volume: number) => void;
  bgm: ReelAudioTrack | null;
  bgmVolume: number;
  onUploadBgm: (file: File) => void;
  onClearBgm: () => void;
  onChangeBgmVolume: (volume: number) => void;
  audioMix: AudioMixConfig;
  onChangeAudioMix: (patch: Partial<AudioMixConfig>) => void;
  onMatchReelToVoiceover: () => void;
  watermark: ReelWatermarkConfig | null;
  watermarkPosition: WatermarkPosition;
  watermarkOpacity: number;
  watermarkSizePercent: number;
  onUploadWatermark: (file: File) => void;
  onClearWatermark: () => void;
  onChangeWatermarkPosition: (pos: WatermarkPosition) => void;
  onChangeWatermarkOpacity: (opacity: number) => void;
  onChangeWatermarkSizePercent: (size: number) => void;
}

const WATERMARK_POSITIONS: Array<{ id: WatermarkPosition; label: string }> = [
  { id: 'top-left', label: 'Top-Left' },
  { id: 'top-right', label: 'Top-Right' },
  { id: 'bottom-left', label: 'Bottom-Left' },
  { id: 'bottom-right', label: 'Bottom-Right' },
];

export const MediaUploadSection: React.FC<MediaUploadSectionProps> = ({
  isOpen,
  onToggleOpen,
  clips,
  totalDurationSec,
  onAddClips,
  onImportJsonScene,
  onMoveClip,
  onRemoveClip,
  voiceover,
  voiceoverVolume,
  onUploadVoiceover,
  onClearVoiceover,
  onChangeVoiceoverVolume,
  bgm,
  bgmVolume,
  onUploadBgm,
  onClearBgm,
  onChangeBgmVolume,
  audioMix,
  onChangeAudioMix,
  onMatchReelToVoiceover,
  watermark,
  watermarkPosition,
  watermarkOpacity,
  watermarkSizePercent,
  onUploadWatermark,
  onClearWatermark,
  onChangeWatermarkPosition,
  onChangeWatermarkOpacity,
  onChangeWatermarkSizePercent,
}) => {
  const clipsInputRef = useRef<HTMLInputElement>(null);
  const jsonFileInputRef = useRef<HTMLInputElement>(null);
  const voiceInputRef = useRef<HTMLInputElement>(null);
  const bgmInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [workspaceSources, setWorkspaceSources] = useState<WorkspaceJsonSource[]>([]);
  const [loadingSources, setLoadingSources] = useState(false);
  const [pastedJson, setPastedJson] = useState('');
  const [jsonImportError, setJsonImportError] = useState<string | null>(null);

  const refreshWorkspaceSources = async () => {
    setLoadingSources(true);
    try {
      const found = await discoverAvailableWorkspaceJsonSources();
      setWorkspaceSources(found);
    } finally {
      setLoadingSources(false);
    }
  };

  useEffect(() => {
    if (jsonModalOpen) {
      void refreshWorkspaceSources();
      setJsonImportError(null);
    }
  }, [jsonModalOpen]);

  const handleImportJsonFile = async (file: File) => {
    setJsonImportError(null);
    try {
      const text = await file.text();
      setPastedJson(text);
      const res = onImportJsonScene(text, file.name);
      if (res.ok) {
        setJsonModalOpen(false);
        setPastedJson('');
      } else {
        setJsonImportError(res.error || 'Could not parse JSON blueprint.');
      }
    } catch {
      setJsonImportError('Could not read the selected JSON file.');
    }
  };

  const handleImportPastedOrSource = (raw: string, label?: string) => {
    setJsonImportError(null);
    const res = onImportJsonScene(raw, label);
    if (res.ok) {
      setJsonModalOpen(false);
      setPastedJson('');
    } else {
      setJsonImportError(res.error || 'Invalid OmniFlow JSON scene.');
    }
  };

  return (
    <section
      aria-labelledby="quick-reel-media-heading"
      className="rounded-2xl border border-zinc-800/90 bg-zinc-900/75"
    >
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-zinc-900 touch-manipulation"
      >
        <div>
          <h2 id="quick-reel-media-heading" className="text-base font-semibold text-zinc-100">
            1. Media
          </h2>
          <p className="text-xs text-zinc-400 tabular-nums">
            {clips.length} {clips.length === 1 ? 'clip' : 'clips'}
            {voiceover ? ` · Voiceover ${formatTimeMMSS(voiceover.durationSec)}` : ' · No voiceover'}
            {bgm ? ' · Music added' : ''}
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
          {/* Photos, Video Clips & OmniFlow JSON Scenes */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-medium text-zinc-200">
                  Photos, Video Clips & JSON Scenes
                </h3>
                <p className="text-xs text-zinc-400">
                  Mix local JPG/PNG/MP4 with OmniFlow Animation JSON scenes
                </p>
              </div>
              <input
                ref={clipsInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,.jpg,.jpeg,.png,.webp,.mp4,.webm"
                className="sr-only"
                aria-label="Upload photos or video clips"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onAddClips(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => clipsInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-3.5 py-2 text-sm font-medium text-emerald-200 transition-colors hover:bg-emerald-500/25 whitespace-nowrap touch-manipulation"
                >
                  <Upload className="h-4 w-4 shrink-0" />
                  <span>Add Photos / Videos</span>
                </button>

                <button
                  type="button"
                  onClick={() => setJsonModalOpen(true)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-indigo-400/50 bg-indigo-500/15 px-3.5 py-2 text-sm font-medium text-indigo-200 transition-colors hover:bg-indigo-500/25 whitespace-nowrap touch-manipulation"
                >
                  <Braces className="h-4 w-4 shrink-0" />
                  <span>Add OmniFlow JSON Scene</span>
                </button>
              </div>
            </div>

            {clips.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/60 px-4 py-6 text-center text-sm text-zinc-400">
                No clips added yet. Tap &ldquo;Add Photos / Videos&rdquo; or &ldquo;Add OmniFlow JSON Scene&rdquo;.
              </div>
            ) : (
              <ul className="space-y-2" aria-label="Uploaded media clips">
                {clips.map((clip, idx) => (
                  <li
                    key={clip.id}
                    className="flex items-center gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/75 p-2.5"
                  >
                    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-zinc-900">
                      {clip.kind === 'image' ? (
                        <img
                          src={clip.objectUrl}
                          alt={clip.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : clip.kind === 'video' ? (
                        <video
                          src={clip.objectUrl}
                          muted
                          playsInline
                          preload="metadata"
                          className="h-full w-full object-cover"
                        />
                      ) : clip.kind === 'json_scene' ? (
                        clip.objectUrl || clip.jsonScene?.thumbnailDataUrl ? (
                          <img
                            src={clip.objectUrl || clip.jsonScene?.thumbnailDataUrl}
                            alt={clip.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-indigo-950 via-zinc-900 to-zinc-950 text-[10px] font-bold uppercase text-indigo-300">
                            JSON
                          </div>
                        )
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-950 to-zinc-900 text-[10px] font-bold uppercase text-emerald-300">
                          {clip.kind === 'intro_card' ? 'Intro' : 'Outro'}
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-sm font-medium text-zinc-100">
                        {clip.kind === 'image' ? (
                          <ImageIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        ) : clip.kind === 'json_scene' ? (
                          <Braces className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                        ) : (
                          <Film className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        )}
                        <span className="truncate">{clip.cardTitle || clip.name}</span>
                        {clip.kind === 'json_scene' && (
                          <span className="shrink-0 rounded border border-indigo-400/50 bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-200">
                            JSON
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
                        Clip {idx + 1} · {clip.durationSec}s
                        {clip.kind === 'json_scene' && clip.jsonScene
                          ? ` · ${clip.jsonScene.sourceLabel} (#${clip.jsonScene.sceneIndex + 1}/${clip.jsonScene.totalScenesInSource})`
                          : clip.nativeDurationSec !== null
                            ? ` · Source ${clip.nativeDurationSec.toFixed(1)}s`
                            : ''}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onMoveClip(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Move ${clip.name} up`}
                        title="Move up"
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-35 touch-manipulation"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMoveClip(idx, 1)}
                        disabled={idx === clips.length - 1}
                        aria-label={`Move ${clip.name} down`}
                        title="Move down"
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-35 touch-manipulation"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveClip(clip.id)}
                        aria-label={`Delete ${clip.name}`}
                        title="Remove clip"
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-rose-400 transition-colors hover:bg-rose-500/15 touch-manipulation"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Read-only Import OmniFlow JSON Scene Modal */}
          {jsonModalOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="import-json-scene-modal-title"
              className="fixed inset-0 z-[140] flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center sm:p-4"
            >
              <div className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-4 shadow-2xl sm:p-5">
                <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3">
                  <div>
                    <h3
                      id="import-json-scene-modal-title"
                      className="text-base font-semibold text-zinc-100"
                    >
                      Add OmniFlow JSON Scene (Read-Only)
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Pick a blueprint from workspace/studio or upload/paste any OmniFlow JSON.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setJsonModalOpen(false)}
                    aria-label="Close JSON scene modal"
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 touch-manipulation"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Section 1: Workspace / App State Read-Only Discovery */}
                <div className="space-y-2 rounded-xl border border-zinc-800/90 bg-zinc-900/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-200">
                      Loaded in Workspace / Studio
                    </span>
                    <button
                      type="button"
                      onClick={() => void refreshWorkspaceSources()}
                      disabled={loadingSources}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 touch-manipulation"
                    >
                      <RefreshCw className={`h-3 w-3 ${loadingSources ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {workspaceSources.length === 0 ? (
                    <p className="text-xs text-zinc-400">
                      No saved animation JSON found in Workspace or MP4 Studio yet — upload or paste below.
                    </p>
                  ) : (
                    <ul className="max-h-[170px] space-y-2 overflow-y-auto pr-1">
                      {workspaceSources.map((src) => (
                        <li
                          key={src.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950 p-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-semibold text-zinc-100">
                                {src.label}
                              </span>
                              <span className="shrink-0 rounded border border-indigo-400/40 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-200">
                                {src.sourceTag}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                              {src.sceneCount} {src.sceneCount === 1 ? 'scene' : 'scenes'} ·{' '}
                              {src.totalDurationSec.toFixed(1)}s total
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleImportPastedOrSource(src.rawJson, src.label)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-indigo-500 px-3 text-xs font-semibold text-white transition-colors hover:bg-indigo-400 whitespace-nowrap touch-manipulation"
                          >
                            <Braces className="h-3.5 w-3.5" />
                            <span>Import Scenes</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Section 2: Upload .JSON File or Paste Raw Blueprint */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-200">
                      Or Upload / Paste Animation JSON
                    </span>
                    <input
                      ref={jsonFileInputRef}
                      type="file"
                      accept=".json,application/json"
                      className="sr-only"
                      aria-label="Upload OmniFlow JSON blueprint file"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          void handleImportJsonFile(file);
                          e.target.value = '';
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => jsonFileInputRef.current?.click()}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800 touch-manipulation"
                    >
                      <Upload className="h-3.5 w-3.5 text-indigo-400" />
                      <span>Upload .JSON File</span>
                    </button>
                  </div>

                  <textarea
                    rows={5}
                    value={pastedJson}
                    onChange={(e) => {
                      setPastedJson(e.target.value);
                      setJsonImportError(null);
                    }}
                    aria-label="Paste OmniFlow animation JSON blueprint"
                    placeholder='{"schemaVersion":"omniflow-master-blueprint-v4","shots":[...]}'
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 p-2.5 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-400 focus:outline-none"
                  />

                  {jsonImportError && (
                    <p
                      role="alert"
                      className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
                    >
                      {jsonImportError}
                    </p>
                  )}

                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setJsonModalOpen(false)}
                      className="min-h-[42px] rounded-xl border border-zinc-700 bg-zinc-900 px-4 text-xs font-medium text-zinc-300 hover:bg-zinc-800 touch-manipulation"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleImportPastedOrSource(pastedJson, 'Pasted JSON Scene')}
                      disabled={!pastedJson.trim()}
                      className="min-h-[42px] rounded-xl bg-indigo-500 px-4 text-xs font-semibold text-white transition-colors hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500 touch-manipulation"
                    >
                      Validate & Import JSON Scenes
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Voiceover & Background Music */}
          <div className="grid gap-3 border-t border-zinc-800/80 pt-4 sm:grid-cols-2">
            {/* Voiceover Audio */}
            <div className="space-y-2.5 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Volume2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span className="text-sm font-medium text-zinc-200">Voiceover Audio</span>
                </div>
                {voiceover && (
                  <button
                    type="button"
                    onClick={onClearVoiceover}
                    aria-label="Remove voiceover audio"
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs text-rose-400 hover:bg-rose-500/15 touch-manipulation"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              <input
                ref={voiceInputRef}
                type="file"
                accept="audio/mpeg,audio/wav,audio/mp4,audio/x-m4a,.mp3,.wav,.m4a"
                className="sr-only"
                aria-label="Upload voiceover audio"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onUploadVoiceover(file);
                    e.target.value = '';
                  }
                }}
              />

              <button
                type="button"
                onClick={() => voiceInputRef.current?.click()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-600 hover:bg-zinc-800 touch-manipulation"
              >
                <Upload className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  {voiceover
                    ? `${voiceover.name} (${formatTimeMMSS(voiceover.durationSec)})`
                    : 'Upload MP3, WAV, or M4A'}
                </span>
              </button>

              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-zinc-400 tabular-nums">
                  <span>Voiceover Volume</span>
                  <span>{voiceoverVolume}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={voiceoverVolume}
                  onChange={(e) => onChangeVoiceoverVolume(Number(e.target.value))}
                  aria-label="Voiceover volume"
                  className="h-2 w-full accent-emerald-500"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-zinc-400 tabular-nums">
                  <span>Voiceover Start Delay</span>
                  <span>{audioMix.voiceoverStartDelaySec.toFixed(1)}s</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.1}
                  value={audioMix.voiceoverStartDelaySec}
                  onChange={(e) =>
                    onChangeAudioMix({ voiceoverStartDelaySec: Number(e.target.value) })
                  }
                  aria-label="Voiceover start delay seconds"
                  className="h-2 w-full accent-emerald-500"
                />
              </label>
            </div>

            {/* Background Music */}
            <div className="space-y-2.5 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Music className="h-4 w-4 shrink-0 text-sky-400" />
                  <span className="text-sm font-medium text-zinc-200">Background Music</span>
                </div>
                {bgm && (
                  <button
                    type="button"
                    onClick={onClearBgm}
                    aria-label="Remove background music"
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs text-rose-400 hover:bg-rose-500/15 touch-manipulation"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              <input
                ref={bgmInputRef}
                type="file"
                accept="audio/mpeg,audio/wav,audio/mp4,audio/x-m4a,.mp3,.wav,.m4a"
                className="sr-only"
                aria-label="Upload background music"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onUploadBgm(file);
                    e.target.value = '';
                  }
                }}
              />

              <button
                type="button"
                onClick={() => bgmInputRef.current?.click()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-600 hover:bg-zinc-800 touch-manipulation"
              >
                <Upload className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  {bgm
                    ? `${bgm.name} (${formatTimeMMSS(bgm.durationSec)})`
                    : 'Optional MP3, WAV, or M4A'}
                </span>
              </button>

              <label className="block space-y-1">
                <div className="flex justify-between text-xs text-zinc-400 tabular-nums">
                  <span>Music Volume</span>
                  <span>{bgmVolume}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={bgmVolume}
                  onChange={(e) => onChangeBgmVolume(Number(e.target.value))}
                  aria-label="Background music volume"
                  className="h-2 w-full accent-emerald-500"
                />
              </label>

              {(() => {
                const bgmMaxTrimSec =
                  bgm && bgm.durationSec > 0.5
                    ? Math.max(0.5, Math.floor((bgm.durationSec - 0.5) * 2) / 2)
                    : 0;
                const clampedTrim =
                  bgm && bgmMaxTrimSec > 0
                    ? Math.min(audioMix.bgmTrimStartSec, bgmMaxTrimSec)
                    : 0;
                return (
                  <label className="block space-y-1">
                    <div className="flex justify-between text-xs text-zinc-400 tabular-nums">
                      <span>Music Trim Start</span>
                      <span>{clampedTrim.toFixed(1)}s</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0.5, bgmMaxTrimSec)}
                      step={0.5}
                      disabled={!bgm || bgmMaxTrimSec <= 0}
                      value={clampedTrim}
                      onChange={(e) =>
                        onChangeAudioMix({ bgmTrimStartSec: Number(e.target.value) })
                      }
                      aria-label="Background music trim start seconds"
                      className="h-2 w-full accent-sky-400 disabled:opacity-45"
                    />
                  </label>
                );
              })()}

              {/* Music Fades & Auto-Ducking Toggles */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-900/75 px-2.5 py-1.5">
                  <span className="text-xs text-zinc-300">Audio Fade-In (0.5s)</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={audioMix.bgmFadeInEnabled}
                    aria-label="Toggle music fade-in"
                    onClick={() =>
                      onChangeAudioMix({ bgmFadeInEnabled: !audioMix.bgmFadeInEnabled })
                    }
                    className={`min-h-[34px] min-w-[52px] rounded-lg border px-2 text-xs font-semibold transition-colors touch-manipulation ${
                      audioMix.bgmFadeInEnabled
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-zinc-700 bg-zinc-950 text-zinc-400'
                    }`}
                  >
                    {audioMix.bgmFadeInEnabled ? 'On' : 'Off'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-900/75 px-2.5 py-1.5">
                  <span className="text-xs text-zinc-300">Audio Fade-Out (1.0s)</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={audioMix.bgmFadeOutEnabled}
                    aria-label="Toggle music fade-out"
                    onClick={() =>
                      onChangeAudioMix({ bgmFadeOutEnabled: !audioMix.bgmFadeOutEnabled })
                    }
                    className={`min-h-[34px] min-w-[52px] rounded-lg border px-2 text-xs font-semibold transition-colors touch-manipulation ${
                      audioMix.bgmFadeOutEnabled
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-zinc-700 bg-zinc-950 text-zinc-400'
                    }`}
                  >
                    {audioMix.bgmFadeOutEnabled ? 'On' : 'Off'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-900/75 px-2.5 py-1.5">
                  <div className="min-w-0">
                    <span className="block text-xs text-zinc-200">Music Auto-Ducking</span>
                    <span className="block text-[10px] text-zinc-400">
                      Lowers music ~50% while voiceover plays
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={audioMix.bgmDuckingEnabled}
                    aria-label="Toggle music auto-ducking"
                    onClick={() =>
                      onChangeAudioMix({ bgmDuckingEnabled: !audioMix.bgmDuckingEnabled })
                    }
                    className={`min-h-[34px] min-w-[52px] shrink-0 rounded-lg border px-2 text-xs font-semibold transition-colors touch-manipulation ${
                      audioMix.bgmDuckingEnabled
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-zinc-700 bg-zinc-950 text-zinc-400'
                    }`}
                  >
                    {audioMix.bgmDuckingEnabled ? 'On' : 'Off'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Voiceover vs Total Timeline Sync Indicator & One-Tap Match */}
          <div className="flex flex-col gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/75 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-zinc-300 tabular-nums">
              <span>
                Voiceover:{' '}
                <strong className="text-emerald-300">
                  {voiceover ? `${voiceover.durationSec.toFixed(1)}s` : 'None'}
                </strong>
              </span>
              {voiceover && audioMix.voiceoverStartDelaySec > 0 && (
                <span className="text-zinc-400">
                  {' '}
                  (+{audioMix.voiceoverStartDelaySec.toFixed(1)}s delay)
                </span>
              )}
              <span className="mx-1.5 text-zinc-600">|</span>
              <span>
                Reel: <strong className="text-zinc-100">{totalDurationSec.toFixed(1)}s</strong>
              </span>
            </div>

            <button
              type="button"
              onClick={onMatchReelToVoiceover}
              disabled={!voiceover || voiceover.durationSec <= 0.5 || clips.length === 0}
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap touch-manipulation"
            >
              Match Reel to Voiceover
            </button>
          </div>

          {/* Brand Logo / Watermark PNG */}
          <div className="space-y-3 border-t border-zinc-800/80 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Stamp className="h-4 w-4 shrink-0 text-zinc-400" />
                <h3 className="text-sm font-medium text-zinc-200">Brand Logo / Watermark PNG</h3>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,.png"
                  className="sr-only"
                  aria-label="Upload watermark PNG"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      onUploadWatermark(file);
                      e.target.value = '';
                    }
                  }}
                />
                {watermark && (
                  <button
                    type="button"
                    onClick={onClearWatermark}
                    aria-label="Remove watermark logo"
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-rose-400 hover:bg-rose-500/15 touch-manipulation"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap touch-manipulation"
                >
                  <Upload className="h-4 w-4 shrink-0" />
                  <span>{watermark ? watermark.name : 'Upload PNG Logo'}</span>
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <span className="mb-1.5 block text-xs text-zinc-400">Watermark Corner</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {WATERMARK_POSITIONS.map((pos) => (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() => onChangeWatermarkPosition(pos.id)}
                      className={`min-h-[44px] rounded-xl border px-2.5 text-xs font-medium transition-colors whitespace-nowrap touch-manipulation ${
                        watermarkPosition === pos.id
                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
                <label className="block space-y-1">
                  <div className="flex justify-between text-xs text-zinc-400 tabular-nums">
                    <span>Logo Opacity</span>
                    <span>{watermarkOpacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={watermarkOpacity}
                    onChange={(e) => onChangeWatermarkOpacity(Number(e.target.value))}
                    aria-label="Watermark opacity"
                    className="h-2 w-full accent-emerald-500"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-xs text-zinc-400 tabular-nums">
                    <span>Logo Size</span>
                    <span>{watermarkSizePercent}%</span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={35}
                    value={watermarkSizePercent}
                    onChange={(e) => onChangeWatermarkSizePercent(Number(e.target.value))}
                    aria-label="Watermark size"
                    className="h-2 w-full accent-emerald-500"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
