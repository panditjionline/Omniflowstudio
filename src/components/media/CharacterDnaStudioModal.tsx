import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  Volume2,
  X,
} from 'lucide-react';
import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { CustomCharacterLibraryPanel } from './CustomCharacterLibraryPanel';
import {
  CHARACTER_ARCHETYPE_OPTIONS,
  CHARACTER_STYLE_PRESETS,
  CharacterAccessory,
  CharacterBeardStyle,
  CharacterDnaProfile,
  CharacterHairStyle,
  CharacterHeadwear,
  CharacterOutfitStyle,
  CharacterTilakStyle,
  createBlankCustomCharacter,
  deleteCharacterProfile,
  getCachedCharacterProfiles,
  saveCharacterProfile,
  saveCustomGlbRecord,
  subscribeCharacterDnaChanges,
} from '../../services/characterDnaStore';
import {
  AVATAR_BACKDROP_OPTIONS,
  AVATAR_EMOTION_OPTIONS,
  AVATAR_GESTURE_OPTIONS,
  AvatarBackdropId,
  AvatarEmotionId,
  AvatarGestureId,
  GlbValidationReport,
  inspectAndValidateGlbBlob,
  renderCharacterDnaPreviewFrame,
} from '../../services/digitalHuman3dEngine';
import { LipSyncVisemeSample, synthesizePreviewViseme } from '../../services/lipSyncVisemeAnalyzer';

interface CharacterDnaStudioModalProps {
  open: boolean;
  onClose: () => void;
  initialCharacterId?: string;
  initialTab?: '3d_dna' | 'custom_2d_library';
  initialUploadMode?: 'single' | 'sheet';
  onSelectForCast?: (characterId: string) => void;
}

const SKIN_TONE_SWATCHES = [
  '#FFF0E2',
  '#FCE0CB',
  '#F5C7A5',
  '#E6B08A',
  '#C88B62',
  '#8A5638',
];

const OUTFIT_COLOR_SWATCHES = [
  '#D97706',
  '#EA580C',
  '#991B1B',
  '#881337',
  '#9D174D',
  '#1D4ED8',
  '#065F46',
  '#1E293B',
  '#6D28D9',
  '#F59E0B',
];

const VOICE_OPTIONS = [
  { id: 'Charon', label: 'Charon (Deep Acharya)' },
  { id: 'Kore', label: 'Kore (Warm Devi / Narrator)' },
  { id: 'Puck', label: 'Puck (Youthful Seeker)' },
  { id: 'Fenrir', label: 'Fenrir (Bold Studio Host)' },
  { id: 'Aoede', label: 'Aoede (Calm Storyteller)' },
];

export function CharacterDnaStudioModal({
  open,
  onClose,
  initialCharacterId,
  initialTab = '3d_dna',
  initialUploadMode,
  onSelectForCast,
}: CharacterDnaStudioModalProps) {
  const [profiles, setProfiles] = useState<CharacterDnaProfile[]>(() =>
    getCachedCharacterProfiles(),
  );
  const [draft, setDraft] = useState<CharacterDnaProfile>(() => {
    const all = getCachedCharacterProfiles();
    return all.find((p) => p.id === initialCharacterId) || all[0];
  });
  const [testSpeech, setTestSpeech] = useState(true);
  const [previewBackdrop, setPreviewBackdrop] = useState<AvatarBackdropId>('temple_courtyard');
  const [previewYaw, setPreviewYaw] = useState(0);
  const [activeTab, setActiveTab] = useState<'3d_dna' | 'custom_2d_library'>(initialTab);
  const [savingNotice, setSavingNotice] = useState<string | null>(null);
  const [glbReport, setGlbReport] = useState<GlbValidationReport | null>(null);
  const [glbError, setGlbError] = useState<string | null>(null);
  const [uploadingGlb, setUploadingGlb] = useState(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const glbInputRef = useRef<HTMLInputElement | null>(null);
  const draftRef = useRef(draft);
  const testSpeechRef = useRef(testSpeech);
  const previewBackdropRef = useRef(previewBackdrop);
  const previewYawRef = useRef(previewYaw);

  draftRef.current = draft;
  testSpeechRef.current = testSpeech;
  previewBackdropRef.current = previewBackdrop;
  previewYawRef.current = previewYaw;

  useEffect(() => {
    const unsub = subscribeCharacterDnaChanges(() => {
      setProfiles(getCachedCharacterProfiles());
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    const all = getCachedCharacterProfiles();
    setProfiles(all);
    const chosen = all.find((p) => p.id === initialCharacterId) || all[0];
    if (chosen) {
      setDraft({ ...chosen });
      setGlbReport(null);
      setGlbError(null);
    }
  }, [open, initialCharacterId, initialTab]);

  // Live 3D Interactive Character Preview Loop (only active on the 3D DNA tab so 2D sheet slicing uses zero extra GPU)
  useEffect(() => {
    if (!open || activeTab !== '3d_dna') return;
    let rafId = 0;
    let lastTs = 0;
    const startMs = performance.now();
    const visemeOut: LipSyncVisemeSample = {
      jawOpen: 0,
      lipRound: 0,
      lipWide: 0,
      lipClose: 0,
      energy: 0,
    };

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (now - lastTs < 33) return; // ~30fps modal preview saves mobile battery/GPU
      lastTs = now;
      const canvas = previewCanvasRef.current;
      if (!canvas) return;
      const sec = (now - startMs) / 1000;
      const cur = draftRef.current;
      if (testSpeechRef.current) {
        synthesizePreviewViseme(sec, true, 0.55 + Math.sin(sec * 3.1) * 0.25, visemeOut);
      } else {
        visemeOut.jawOpen = 0;
        visemeOut.lipRound = 0;
        visemeOut.lipWide = 0;
        visemeOut.lipClose = 0.4;
        visemeOut.energy = 0;
      }

      renderCharacterDnaPreviewFrame({
        canvas,
        profile: cur,
        globalSec: sec,
        viseme: visemeOut,
        gesture: cur.defaultGesture,
        emotion: cur.defaultEmotion,
        backdrop: previewBackdropRef.current,
        yawOffset: previewYawRef.current,
      });
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [open, activeTab]);

  if (!open) return null;

  const updateDraft = (patch: Partial<CharacterDnaProfile>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const handleSave = async () => {
    const saved = await saveCharacterProfile(draft);
    setDraft({ ...saved });
    setSavingNotice(`Saved "${saved.name}" to IndexedDB!`);
    window.setTimeout(() => setSavingNotice(null), 2600);
  };

  const handleDuplicate = async () => {
    const copy = createBlankCustomCharacter(draft, `${draft.name} (Custom)`);
    const saved = await saveCharacterProfile(copy);
    setDraft({ ...saved });
    setSavingNotice(`Created "${saved.name}"!`);
    window.setTimeout(() => setSavingNotice(null), 2600);
  };

  const handleNewBlank = async () => {
    const fresh = createBlankCustomCharacter(profiles[0], `Character ${profiles.length + 1}`);
    const saved = await saveCharacterProfile(fresh);
    setDraft({ ...saved });
    setSavingNotice(`Created "${saved.name}"!`);
    window.setTimeout(() => setSavingNotice(null), 2600);
  };

  const handleDelete = async () => {
    if (draft.isBuiltIn) return;
    await deleteCharacterProfile(draft.id);
    const remaining = getCachedCharacterProfiles();
    if (remaining[0]) setDraft({ ...remaining[0] });
  };

  const handleImportGlb = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.glb')) {
      setGlbError('Please select a binary .glb 3D avatar file.');
      return;
    }
    setUploadingGlb(true);
    setGlbError(null);
    setGlbReport(null);
    try {
      const report = await inspectAndValidateGlbBlob(file);
      const glbId = `glb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      await saveCustomGlbRecord({
        id: glbId,
        name: file.name,
        blob: file,
        triangleCount: report.triangleCount,
        hasMorphMouth: report.hasMorphMouth,
        hasJawBone: report.hasJawBone,
        updatedAt: Date.now(),
      });
      setGlbReport(report);
      const nextDraft: CharacterDnaProfile = {
        ...draft,
        customGlbId: glbId,
        customGlbName: file.name,
        customGlbTriangleCount: report.triangleCount,
        customGlbMobileSafety: report.mobileSafety,
      };
      setDraft(nextDraft);
      await saveCharacterProfile(nextDraft);
      setSavingNotice(`Imported .glb "${file.name}" (${Math.round(report.triangleCount / 1000)}k tris)`);
      window.setTimeout(() => setSavingNotice(null), 3200);
    } catch (err) {
      setGlbError(err instanceof Error ? err.message : 'Could not parse .glb file.');
    } finally {
      setUploadingGlb(false);
    }
  };

  const handleClearGlb = async () => {
    const nextDraft: CharacterDnaProfile = {
      ...draft,
      customGlbId: undefined,
      customGlbName: undefined,
      customGlbTriangleCount: undefined,
      customGlbMobileSafety: undefined,
    };
    setDraft(nextDraft);
    setGlbReport(null);
    await saveCharacterProfile(nextDraft);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-zinc-700/80 bg-zinc-950 shadow-2xl">
        {/* Sticky Header */}
        <div className="sticky top-0 z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950/95 px-4 py-3 backdrop-blur-sm">
          <div className="flex min-w-0 items-center gap-2">
            <UserRound className="h-4.5 w-4.5 shrink-0 text-cyan-400" />
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-white">
                Character Studio &amp; Custom Character Library
              </h2>
              <p className="truncate text-[11px] text-zinc-400">
                Manage 3D Character DNA (.glb) and reusable 2D Custom PNG/WebP Sprites + 10 Studio Presets
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {savingNotice && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{savingNotice}</span>
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Character Studio"
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-600 bg-zinc-800 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-colors hover:border-zinc-500 hover:bg-zinc-700"
            >
              <X className="h-3.5 w-3.5" />
              <span>Close</span>
            </button>
          </div>
        </div>

        {/* Studio Mode Tabs */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-zinc-800 bg-zinc-900/70 px-4 py-2">
          <button
            type="button"
            onClick={() => setActiveTab('custom_2d_library')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
              activeTab === 'custom_2d_library'
                ? 'border-amber-400/70 bg-amber-400/15 text-amber-200'
                : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>Custom Character Library (2D Sprites &amp; Presets)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('3d_dna')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
              activeTab === '3d_dna'
                ? 'border-cyan-400/70 bg-cyan-500/15 text-cyan-200'
                : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            <span>3D Character DNA &amp; .glb</span>
          </button>
        </div>

        {activeTab === 'custom_2d_library' ? (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <CustomCharacterLibraryPanel
                initialUploadMode={initialUploadMode}
                onNotice={(msg) => {
                  setSavingNotice(msg);
                  window.setTimeout(() => setSavingNotice(null), 2600);
                }}
              />
            </div>
            {/* Persistent Sticky Footer for Custom Character Library Tab */}
            <div className="sticky bottom-0 z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-900/95 px-4 py-3 backdrop-blur-sm">
              <p className="text-[11px] text-zinc-400">
                Changes save automatically to your Custom Character Library.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-zinc-950 shadow-sm transition-colors hover:bg-emerald-400"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Done &amp; Close</span>
              </button>
            </div>
          </>
        ) : (
          <>
        {/* Saved Character Roster Strip */}
        <div className="flex items-center gap-2 overflow-x-auto border-b border-zinc-800/80 bg-zinc-900/50 px-4 py-2">
          {profiles.map((p) => {
            const active = p.id === draft.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setDraft({ ...p });
                  setGlbReport(null);
                  setGlbError(null);
                }}
                className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-white'
                }`}
              >
                <span
                  className="h-3 w-3 rounded-full border border-white/30"
                  style={{ backgroundColor: p.primaryOutfitHex }}
                />
                <span>{p.name}</span>
                {p.customGlbId && (
                  <span className="rounded bg-violet-500/25 px-1 text-[9px] font-bold text-violet-200">
                    GLB
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => void handleNewBlank()}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-dashed border-amber-500/50 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Character</span>
          </button>
        </div>

        {/* Main 2-Column Body: Live 3D Stage (Left) + DNA Controls (Right) */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-12">
          {/* Left: Live Interactive 3D Stage Preview */}
          <div className="flex flex-col gap-2.5 lg:col-span-5">
            <div className="relative overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900">
              <canvas
                ref={previewCanvasRef}
                width={420}
                height={520}
                className="h-[340px] w-full object-contain sm:h-[400px]"
              />
              <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
                <span className="rounded-md bg-zinc-950/85 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">
                  {draft.customGlbName ? `GLB: ${draft.customGlbName}` : 'Procedural 3D Rig'}
                </span>
                <span className="rounded-md bg-zinc-950/85 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                  {draft.stylePreset.replace(/_/g, ' ')}
                </span>
              </div>
            </div>

            {/* Preview Controls (Lip-Sync Test, Turn Angle, Stage Backdrop) */}
            <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setTestSpeech((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                    testSpeech
                      ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
                      : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                  }`}
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>{testSpeech ? 'Lip-Sync Test: ON' : 'Lip-Sync Test: OFF'}</span>
                </button>
                <select
                  value={previewBackdrop}
                  onChange={(e) => setPreviewBackdrop(e.target.value as AvatarBackdropId)}
                  aria-label="Preview 3D Backdrop"
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px] text-zinc-200 focus:border-cyan-400 focus:outline-none"
                >
                  {AVATAR_BACKDROP_OPTIONS.filter((b) => b.id !== 'ai_backdrop_overlay').map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10.5px] text-zinc-400">Turn 3D View</span>
                <input
                  type="range"
                  min={-0.85}
                  max={0.85}
                  step={0.05}
                  value={previewYaw}
                  onChange={(e) => setPreviewYaw(parseFloat(e.target.value))}
                  className="flex-1 accent-cyan-400"
                />
                <button
                  type="button"
                  onClick={() => setPreviewYaw(0)}
                  title="Reset view angle"
                  className="rounded border border-zinc-700 p-1 text-zinc-400 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              </div>
            </div>

            {/* Optional Custom .glb Importer */}
            <div className="space-y-2 rounded-xl border border-violet-500/35 bg-violet-950/20 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-violet-200">
                  <Box className="h-3.5 w-3.5" />
                  <span>Optional Custom .glb 3D Avatar</span>
                </div>
                {draft.customGlbId && (
                  <button
                    type="button"
                    onClick={() => void handleClearGlb()}
                    className="text-[10px] font-semibold text-rose-300 hover:underline"
                  >
                    Revert to Procedural
                  </button>
                )}
              </div>
              <input
                ref={glbInputRef}
                type="file"
                accept=".glb"
                onChange={(e) => void handleImportGlb(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingGlb}
                onClick={() => glbInputRef.current?.click()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-violet-500/50 bg-violet-500/20 px-3 py-2 text-[11px] font-semibold text-violet-100 hover:bg-violet-500/30 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>
                  {uploadingGlb
                    ? 'Inspecting .glb mesh & lip-sync...'
                    : draft.customGlbName
                      ? `Replace .glb (${draft.customGlbName})`
                      : 'Import Custom .glb Avatar (Auto-Scale 1.8m)'}
                </span>
              </button>
              {glbReport && (
                <div
                  className={`rounded-lg border px-2.5 py-1.5 text-[10.5px] ${
                    glbReport.mobileSafety === 'safe'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      : 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    {glbReport.mobileSafety === 'safe' ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {(glbReport.triangleCount / 1000).toFixed(1)}k tris ·{' '}
                      {glbReport.hasMorphMouth
                        ? 'Mouth Morphs Linked'
                        : glbReport.hasJawBone
                          ? 'Jaw Bone Linked'
                          : 'Head-Bob Sync'}
                    </span>
                  </div>
                  {glbReport.warningMessage && (
                    <p className="mt-0.5 text-[10px] opacity-90">{glbReport.warningMessage}</p>
                  )}
                </div>
              )}
              {glbError && <p className="text-[10.5px] text-rose-300">{glbError}</p>}
            </div>
          </div>

          {/* Right: 1-Tap Style Presets + Parametric Character DNA Editor */}
          <div className="space-y-4 lg:col-span-7">
            {/* 1. 5 One-Tap Style Presets */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                <span>1-Tap Visual Style Presets</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {CHARACTER_STYLE_PRESETS.map((preset) => {
                  const active = draft.stylePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => updateDraft(preset.patch)}
                      className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'border-amber-400/75 bg-amber-500/15 text-amber-100'
                          : 'border-zinc-800 bg-zinc-900/75 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <div className="text-[9.5px] font-bold uppercase text-amber-300">
                        {preset.badge}
                      </div>
                      <div className="text-[11px] font-semibold">{preset.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Identity & Archetype */}
            <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-zinc-300">Character Name</span>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => updateDraft({ name: e.target.value })}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-zinc-300">Role Archetype</span>
                <select
                  value={draft.archetype}
                  onChange={(e) => {
                    const found = CHARACTER_ARCHETYPE_OPTIONS.find((a) => a.id === e.target.value);
                    if (found) updateDraft(found.patch);
                  }}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                >
                  {CHARACTER_ARCHETYPE_OPTIONS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>

              {/* Skin Tone Swatches */}
              <div className="space-y-1 sm:col-span-2">
                <span className="text-[10.5px] font-semibold text-zinc-300">Skin Tone</span>
                <div className="flex flex-wrap items-center gap-2">
                  {SKIN_TONE_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateDraft({ skinToneHex: hex })}
                      aria-label={`Skin tone ${hex}`}
                      className={`h-6 w-6 rounded-full border-2 ${
                        draft.skinToneHex.toLowerCase() === hex.toLowerCase()
                          ? 'scale-110 border-cyan-300'
                          : 'border-zinc-700'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={draft.skinToneHex}
                    onChange={(e) => updateDraft({ skinToneHex: e.target.value })}
                    className="h-6 w-8 cursor-pointer rounded border border-zinc-700 bg-zinc-950"
                  />
                </div>
              </div>

              {/* Face/Jaw/Age Proportions */}
              <label className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>Face Width</span>
                  <span>{Math.round(draft.faceWidth * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.86}
                  max={1.14}
                  step={0.02}
                  value={draft.faceWidth}
                  onChange={(e) => updateDraft({ faceWidth: parseFloat(e.target.value) })}
                  className="w-full accent-cyan-400"
                />
              </label>
              <label className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>Jaw Strength</span>
                  <span>{Math.round(draft.jawStrength * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.86}
                  max={1.14}
                  step={0.02}
                  value={draft.jawStrength}
                  onChange={(e) => updateDraft({ jawStrength: parseFloat(e.target.value) })}
                  className="w-full accent-cyan-400"
                />
              </label>
            </div>

            {/* 3. Hair, Beard, Headwear & Sacred Tilak */}
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-zinc-300">Hair / Jata Style</span>
                <select
                  value={draft.hairStyle}
                  onChange={(e) => updateDraft({ hairStyle: e.target.value as CharacterHairStyle })}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px] text-white"
                >
                  <option value="short_groomed">Short Groomed</option>
                  <option value="long_flowing">Long Flowing</option>
                  <option value="ascetic_jata">Ascetic Jata Bun</option>
                  <option value="side_part_modern">Modern Side Part</option>
                  <option value="bald_shikha">Vedic Shikha</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-zinc-300">Beard / Mustache</span>
                <select
                  value={draft.beardStyle}
                  onChange={(e) => updateDraft({ beardStyle: e.target.value as CharacterBeardStyle })}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px] text-white"
                >
                  <option value="none">Clean Shaven</option>
                  <option value="short_trimmed">Short Trimmed</option>
                  <option value="royal_full">Royal Full Beard</option>
                  <option value="mustache_only">Mustache Only</option>
                  <option value="sage_long">Long Rishi Beard</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-zinc-300">Turban / Crown</span>
                <select
                  value={draft.headwear}
                  onChange={(e) => updateDraft({ headwear: e.target.value as CharacterHeadwear })}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px] text-white"
                >
                  <option value="none">None</option>
                  <option value="saffron_pagdi">Pagdi / Turban (पगड़ी)</option>
                  <option value="royal_mukut">Royal Mukut Crown (मुकुट)</option>
                  <option value="gold_circlet">Golden Circlet</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-zinc-300">Forehead Tilak</span>
                <select
                  value={draft.tilakStyle}
                  onChange={(e) => updateDraft({ tilakStyle: e.target.value as CharacterTilakStyle })}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px] text-white"
                >
                  <option value="tripundra">Tripundra (त्रिपुंड)</option>
                  <option value="chandan_tilak">Chandan Tilak (चंदन तिलक)</option>
                  <option value="kumkum_bindi">Kumkum Bindi (बिंदी)</option>
                  <option value="none">None</option>
                </select>
              </label>
            </div>

            {/* 4. Attire, Colors, Accessories & Voice DNA */}
            <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <label className="space-y-1">
                  <span className="text-[10.5px] font-semibold text-zinc-300">Outfit Style</span>
                  <select
                    value={draft.outfitStyle}
                    onChange={(e) =>
                      updateDraft({ outfitStyle: e.target.value as CharacterOutfitStyle })
                    }
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px] text-white"
                  >
                    <option value="vedic_kurta">Vedic Zari Kurta</option>
                    <option value="royal_silk">Royal Silk Tunic</option>
                    <option value="saree_drape">Ceremonial Saree Drape</option>
                    <option value="modern_blazer">Modern Studio Blazer</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[10.5px] font-semibold text-zinc-300">Accessory</span>
                  <select
                    value={draft.accessory}
                    onChange={(e) => updateDraft({ accessory: e.target.value as CharacterAccessory })}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px] text-white"
                  >
                    <option value="rudraksha_mala">Rudraksha Mala</option>
                    <option value="gold_haar">Royal Gold Haar</option>
                    <option value="none">None</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 self-end pb-1.5">
                  <input
                    type="checkbox"
                    checked={draft.angavastramEnabled}
                    onChange={(e) => updateDraft({ angavastramEnabled: e.target.checked })}
                    className="h-4 w-4 rounded accent-amber-400"
                  />
                  <span className="text-[11px] font-semibold text-zinc-200">Angavastram Shawl</span>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <span className="text-[10px] font-semibold text-zinc-400">Primary Outfit Color</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {OUTFIT_COLOR_SWATCHES.slice(0, 7).map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => updateDraft({ primaryOutfitHex: hex })}
                        className={`h-5 w-5 rounded-md border ${
                          draft.primaryOutfitHex.toLowerCase() === hex.toLowerCase()
                            ? 'scale-110 border-white'
                            : 'border-zinc-700'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={draft.primaryOutfitHex}
                      onChange={(e) => updateDraft({ primaryOutfitHex: e.target.value })}
                      className="h-5 w-7 cursor-pointer rounded border border-zinc-700 bg-zinc-950"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] font-semibold text-zinc-400">Secondary / Shawl Color</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {OUTFIT_COLOR_SWATCHES.slice(2, 9).map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => updateDraft({ secondaryOutfitHex: hex })}
                        className={`h-5 w-5 rounded-md border ${
                          draft.secondaryOutfitHex.toLowerCase() === hex.toLowerCase()
                            ? 'scale-110 border-white'
                            : 'border-zinc-700'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={draft.secondaryOutfitHex}
                      onChange={(e) => updateDraft({ secondaryOutfitHex: e.target.value })}
                      className="h-5 w-7 cursor-pointer rounded border border-zinc-700 bg-zinc-950"
                    />
                  </div>
                </div>
              </div>

              {/* Voice & Behavior DNA */}
              <div className="grid grid-cols-1 gap-2 border-t border-zinc-800 pt-2.5 sm:grid-cols-3">
                <label className="space-y-1">
                  <span className="text-[10px] font-semibold text-zinc-400">Locked Voice DNA</span>
                  <select
                    value={draft.defaultVoiceName}
                    onChange={(e) => updateDraft({ defaultVoiceName: e.target.value })}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px] text-white"
                  >
                    {VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-semibold text-zinc-400">Default Emotion</span>
                  <select
                    value={draft.defaultEmotion}
                    onChange={(e) =>
                      updateDraft({ defaultEmotion: e.target.value as AvatarEmotionId })
                    }
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px] text-white"
                  >
                    {AVATAR_EMOTION_OPTIONS.map((em) => (
                      <option key={em.id} value={em.id}>
                        {em.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-semibold text-zinc-400">Default Gesture</span>
                  <select
                    value={draft.defaultGesture}
                    onChange={(e) =>
                      updateDraft({ defaultGesture: e.target.value as AvatarGestureId })
                    }
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px] text-white"
                  >
                    {AVATAR_GESTURE_OPTIONS.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Footer Actions */}
        <div className="sticky bottom-0 z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-900/95 px-4 py-3 backdrop-blur-sm">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDuplicate()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Duplicate</span>
            </button>
            {!draft.isBuiltIn && (
              <button
                type="button"
                onClick={() => void handleDelete()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onSelectForCast && (
              <button
                type="button"
                onClick={() => {
                  void handleSave();
                  onSelectForCast(draft.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/60 bg-cyan-500/20 px-3.5 py-1.5 text-xs font-bold text-cyan-100 hover:bg-cyan-500/30"
              >
                <UserRound className="h-3.5 w-3.5" />
                <span>Save &amp; Cast Character</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-300"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Save Character</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-600 bg-zinc-800 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-zinc-700"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Done &amp; Close</span>
            </button>
          </div>
        </div>
          </>
        )}
      </div>
    </div>
  );
}
