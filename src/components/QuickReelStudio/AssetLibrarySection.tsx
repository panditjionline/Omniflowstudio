import React, { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  Braces,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eraser,
  FolderOpen,
  HardDrive,
  Layers,
  Palette,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { countRecoverablePersistedClips, formatStorageBytesLabel } from './assetLibraryDb';
import {
  ReelMediaClip,
  ReusableSceneTemplate,
  SavedBrandPreset,
  SavedReelProject,
  StorageUsageSummary,
} from './types';

export type LibraryTabId = 'projects' | 'brands' | 'scenes';

interface AssetLibrarySectionProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  activeTab: LibraryTabId;
  onChangeTab: (tab: LibraryTabId) => void;
  clips: ReelMediaClip[];
  selectedClipId: string | null;
  projects: SavedReelProject[];
  brandPresets: SavedBrandPreset[];
  reusableScenes: ReusableSceneTemplate[];
  storageUsage: StorageUsageSummary;
  storageNotice: string | null;
  onSaveProject: (title: string) => Promise<void>;
  onLoadProject: (project: SavedReelProject) => void;
  onDuplicateProject: (projectId: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onSaveBrandPreset: (name: string) => Promise<void>;
  onApplyBrandPreset: (preset: SavedBrandPreset) => void;
  onRenameBrandPreset: (id: string, nextName: string) => Promise<void>;
  onDeleteBrandPreset: (id: string) => Promise<void>;
  onSaveClipToLibrary: (clip: ReelMediaClip, customName?: string) => Promise<void>;
  onAddLibrarySceneToTimeline: (template: ReusableSceneTemplate) => void;
  onDeleteLibraryScene: (id: string) => Promise<void>;
  onClearUnusedCache: () => Promise<void>;
}

export const AssetLibrarySection: React.FC<AssetLibrarySectionProps> = ({
  isOpen,
  onToggleOpen,
  activeTab,
  onChangeTab,
  clips,
  selectedClipId,
  projects,
  brandPresets,
  reusableScenes,
  storageUsage,
  storageNotice,
  onSaveProject,
  onLoadProject,
  onDuplicateProject,
  onDeleteProject,
  onSaveBrandPreset,
  onApplyBrandPreset,
  onRenameBrandPreset,
  onDeleteBrandPreset,
  onSaveClipToLibrary,
  onAddLibrarySceneToTimeline,
  onDeleteLibraryScene,
  onClearUnusedCache,
}) => {
  const [projectTitle, setProjectTitle] = useState('');
  const [brandName, setBrandName] = useState('');
  const [sceneName, setSceneName] = useState('');
  const [clipToSaveId, setClipToSaveId] = useState<string>('');
  const [renamingPresetId, setRenamingPresetId] = useState<string | null>(null);
  const [renamingDraft, setRenamingDraft] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  useEffect(() => {
    if (selectedClipId && clips.some((c) => c.id === selectedClipId)) {
      setClipToSaveId(selectedClipId);
    } else if (clips.length > 0 && !clips.some((c) => c.id === clipToSaveId)) {
      setClipToSaveId(clips[0].id);
    } else if (clips.length === 0) {
      setClipToSaveId('');
    }
  }, [clips, selectedClipId, clipToSaveId]);

  const targetClipForLibrary =
    clips.find((c) => c.id === clipToSaveId) ?? clips[0] ?? null;

  const handleSaveProjectClick = async () => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      await onSaveProject(projectTitle);
      setProjectTitle('');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveBrandClick = async () => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      await onSaveBrandPreset(brandName);
      setBrandName('');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveSceneClick = async () => {
    if (busyAction || !targetClipForLibrary) return;
    setBusyAction(true);
    try {
      await onSaveClipToLibrary(targetClipForLibrary, sceneName);
      setSceneName('');
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmRename = async (id: string) => {
    if (!renamingDraft.trim()) return;
    setBusyAction(true);
    try {
      await onRenameBrandPreset(id, renamingDraft);
      setRenamingPresetId(null);
      setRenamingDraft('');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <section
      aria-labelledby="quick-reel-library-heading"
      data-testid="quick-reel-library-section"
      className="min-w-0 overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-900/75"
    >
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-zinc-900 touch-manipulation"
      >
        <div className="min-w-0">
          <h2 id="quick-reel-library-heading" className="text-base font-semibold text-zinc-100">
            0. Local Library & Projects
          </h2>
          <p className="truncate text-xs text-zinc-400 tabular-nums">
            {projects.length} {projects.length === 1 ? 'project' : 'projects'} ·{' '}
            {brandPresets.length} brand kits · {reusableScenes.length} saved scenes
          </p>
        </div>
        {isOpen ? (
          <ChevronUp className="h-5 w-5 shrink-0 text-zinc-400" />
        ) : (
          <ChevronDown className="h-5 w-5 shrink-0 text-zinc-400" />
        )}
      </button>

      {isOpen && (
        <div className="space-y-4 border-t border-zinc-800/80 p-4">
          {storageNotice && (
            <div
              role="status"
              className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
            >
              {storageNotice}
            </div>
          )}

          {/* 3-Tab Library Switcher */}
          <div
            role="tablist"
            aria-label="Quick Reel Asset Library Tabs"
            className="grid grid-cols-3 gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'projects'}
              onClick={() => onChangeTab('projects')}
              className={`flex min-h-[40px] items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] font-semibold transition-colors sm:gap-1.5 sm:px-2 sm:text-xs touch-manipulation ${
                activeTab === 'projects'
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'text-zinc-300 hover:bg-zinc-900'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate sm:hidden">Projects ({projects.length})</span>
              <span className="hidden truncate sm:inline">My Projects ({projects.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'brands'}
              onClick={() => onChangeTab('brands')}
              className={`flex min-h-[40px] items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] font-semibold transition-colors sm:gap-1.5 sm:px-2 sm:text-xs touch-manipulation ${
                activeTab === 'brands'
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'text-zinc-300 hover:bg-zinc-900'
              }`}
            >
              <Palette className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate sm:hidden">Brands ({brandPresets.length})</span>
              <span className="hidden truncate sm:inline">Brand Kits ({brandPresets.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'scenes'}
              onClick={() => onChangeTab('scenes')}
              className={`flex min-h-[40px] items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] font-semibold transition-colors sm:gap-1.5 sm:px-2 sm:text-xs touch-manipulation ${
                activeTab === 'scenes'
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'text-zinc-300 hover:bg-zinc-900'
              }`}
            >
              <Layers className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Library ({reusableScenes.length})</span>
            </button>
          </div>

          {/* TAB 1: MY PROJECTS */}
          {activeTab === 'projects' && (
            <div className="space-y-3" data-testid="library-tab-projects">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  placeholder="Project title (e.g. Rashifal Reel #12)"
                  aria-label="Project title to save"
                  className="min-h-[44px] flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleSaveProjectClick()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap touch-manipulation"
                >
                  <Save className="h-4 w-4 shrink-0" />
                  <span>Save Project</span>
                </button>
              </div>

              {projects.length === 0 ? (
                <p className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/60 px-3 py-4 text-center text-xs text-zinc-400">
                  No saved Reel projects yet. Save your timeline here to reload or duplicate for future Reels.
                </p>
              ) : (
                <ul className="max-h-[240px] space-y-2 overflow-y-auto pr-1">
                  {projects.map((proj) => {
                    const totalSec = proj.clips.reduce(
                      (acc, c) => acc + (Number.isFinite(c.durationSec) ? c.durationSec : 0),
                      0,
                    );
                    const clipStats = countRecoverablePersistedClips(proj.clips);
                    return (
                      <li
                        key={proj.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800/85 bg-zinc-950/80 p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-zinc-100">
                            {proj.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                            {clipStats.sessionOnlyCount > 0
                              ? `${clipStats.recoverableCount}/${proj.clips.length} clips (${clipStats.sessionOnlyCount} session-only)`
                              : `${proj.clips.length} clips`}{' '}
                            · {totalSec.toFixed(1)}s · {proj.aspectRatio} · {proj.fps}fps
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onLoadProject(proj)}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 touch-manipulation"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                            <span>Load</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDuplicateProject(proj.id)}
                            aria-label={`Duplicate project ${proj.title}`}
                            title="Duplicate to swap voiceover/media"
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 touch-manipulation"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Duplicate</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteProject(proj.id)}
                            aria-label={`Delete project ${proj.title}`}
                            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-rose-400 hover:bg-rose-500/15 touch-manipulation"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* TAB 2: BRAND PRESETS */}
          {activeTab === 'brands' && (
            <div className="space-y-3" data-testid="library-tab-brands">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder="Brand kit name (e.g. Channel Main Kit)"
                  aria-label="Brand preset name"
                  className="min-h-[44px] flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleSaveBrandClick()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap touch-manipulation"
                >
                  <Palette className="h-4 w-4 shrink-0" />
                  <span>Save Current as Brand Preset</span>
                </button>
              </div>

              {brandPresets.length === 0 ? (
                <p className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/60 px-3 py-4 text-center text-xs text-zinc-400">
                  Save your watermark logo, corner/size, caption look, and CTA text once — apply to future Reels in one tap.
                </p>
              ) : (
                <ul className="max-h-[240px] space-y-2 overflow-y-auto pr-1">
                  {brandPresets.map((preset) => {
                    const isRenaming = renamingPresetId === preset.id;
                    return (
                      <li
                        key={preset.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800/85 bg-zinc-950/80 p-3"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          {preset.logoDataUrl ? (
                            <img
                              src={preset.logoDataUrl}
                              alt={preset.name}
                              className="h-10 w-10 shrink-0 rounded-lg border border-zinc-800 bg-zinc-900 object-contain p-1"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-xs font-bold text-emerald-300">
                              KIT
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            {isRenaming ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={renamingDraft}
                                  onChange={(e) => setRenamingDraft(e.target.value)}
                                  aria-label={`Rename ${preset.name}`}
                                  className="min-h-[36px] w-full rounded-lg border border-emerald-500/60 bg-zinc-900 px-2.5 text-xs text-zinc-100 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleConfirmRename(preset.id)}
                                  aria-label="Confirm preset rename"
                                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-emerald-500 text-zinc-950"
                                >
                                  <Check className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingPresetId(null);
                                    setRenamingDraft('');
                                  }}
                                  aria-label="Cancel preset rename"
                                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-300"
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              </div>
                            ) : (
                              <>
                                <p className="truncate text-sm font-semibold text-zinc-100">
                                  {preset.name}
                                </p>
                                <p className="truncate text-[11px] text-zinc-400">
                                  {preset.watermarkPosition} · {preset.captionStyle.visualPreset}
                                  {preset.outroCtaText ? ` · CTA: ${preset.outroCtaText}` : ''}
                                </p>
                              </>
                            )}
                          </div>
                        </div>

                        {!isRenaming && (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onApplyBrandPreset(preset)}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 touch-manipulation"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>Apply</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingPresetId(preset.id);
                                setRenamingDraft(preset.name);
                              }}
                              aria-label={`Rename preset ${preset.name}`}
                              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 touch-manipulation"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteBrandPreset(preset.id)}
                              aria-label={`Delete preset ${preset.name}`}
                              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-rose-400 hover:bg-rose-500/15 touch-manipulation"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* TAB 3: REUSABLE SCENES LIBRARY */}
          {activeTab === 'scenes' && (
            <div className="space-y-3" data-testid="library-tab-scenes">
              <div className="space-y-2 rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
                <span className="block text-xs font-semibold text-zinc-200">
                  Save Timeline Clip as Reusable Template
                </span>
                {clips.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    Add a JSON Scene, Intro/Outro Card, or Media Clip to the timeline first, then save it here.
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-12">
                    <select
                      value={targetClipForLibrary?.id || ''}
                      onChange={(e) => setClipToSaveId(e.target.value)}
                      aria-label="Choose timeline clip to save to library"
                      className="min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none sm:col-span-5"
                    >
                      {clips.map((c, idx) => (
                        <option key={c.id} value={c.id}>
                          #{idx + 1} · {c.cardTitle || c.name} ({c.kind === 'json_scene' ? 'JSON' : c.kind})
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={sceneName}
                      onChange={(e) => setSceneName(e.target.value)}
                      placeholder="Template label (e.g. Intro Hook)"
                      aria-label="Reusable scene template name"
                      className="min-h-[42px] rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:col-span-4"
                    />
                    <button
                      type="button"
                      disabled={busyAction || !targetClipForLibrary}
                      onClick={() => void handleSaveSceneClick()}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-indigo-500 px-3 text-xs font-semibold text-white transition-colors hover:bg-indigo-400 disabled:opacity-50 sm:col-span-3 touch-manipulation"
                    >
                      <BookmarkPlus className="h-4 w-4 shrink-0" />
                      <span>Save Clip</span>
                    </button>
                  </div>
                )}
              </div>

              {reusableScenes.length === 0 ? (
                <p className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/60 px-3 py-4 text-center text-xs text-zinc-400">
                  No saved scene templates yet. Save any JSON Scene, Intro Hook, or Outro CTA to insert in one tap.
                </p>
              ) : (
                <ul className="max-h-[240px] space-y-2 overflow-y-auto pr-1">
                  {reusableScenes.map((tpl) => (
                    <li
                      key={tpl.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800/85 bg-zinc-950/80 p-3"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-indigo-400/35 bg-indigo-500/15 text-[10px] font-bold uppercase text-indigo-200">
                          {tpl.category === 'json_scene' ? (
                            <Braces className="h-4 w-4" />
                          ) : tpl.category === 'intro_card' ? (
                            'IN'
                          ) : tpl.category === 'outro_card' ? (
                            'OUT'
                          ) : (
                            'CLIP'
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-semibold text-zinc-100">
                              {tpl.name}
                            </p>
                            <span className="shrink-0 rounded border border-indigo-400/40 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-200">
                              {tpl.category === 'json_scene'
                                ? 'JSON'
                                : tpl.category.replace('_', ' ')}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-zinc-400 tabular-nums">
                            {tpl.clipTemplate.durationSec}s ·{' '}
                            {tpl.clipTemplate.jsonScene?.sourceLabel || tpl.clipTemplate.name}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onAddLibrarySceneToTimeline(tpl)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-indigo-500 px-3 text-xs font-semibold text-white hover:bg-indigo-400 whitespace-nowrap touch-manipulation"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add to Timeline</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteLibraryScene(tpl.id)}
                          aria-label={`Delete library template ${tpl.name}`}
                          className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-rose-400 hover:bg-rose-500/15 touch-manipulation"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Storage Usage & Cache Cleanup Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-3 py-2">
            <div className="flex items-center gap-2 text-xs text-zinc-300 tabular-nums">
              <HardDrive className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span data-testid="local-library-storage-usage">
                Local Library: ~{formatStorageBytesLabel(storageUsage.estimatedBytes)} used
              </span>
            </div>
            <button
              type="button"
              onClick={() => void onClearUnusedCache()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap touch-manipulation"
            >
              <Eraser className="h-3.5 w-3.5 text-amber-300" />
              <span>Clear Unused Cache</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
