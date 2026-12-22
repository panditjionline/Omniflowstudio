import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Grid2x2,
  Image as ImageIcon,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  CHARACTER_PRESET_CATALOG,
  compressCharacterSpriteFile,
  CustomCharacterSpriteEntry,
  deleteCustomCharacterSprite,
  exportCustomCharacterLibraryJson,
  importCustomCharacterLibraryJson,
  loadCustomCharacterLibrary,
  POSE_SLOT_TEMPLATES,
  PoseSlotTemplateId,
  saveActiveCustomCharacterOverrideId,
  saveCustomCharacterSprite,
  saveMultipleCustomCharacterSprites,
  slugifyCharacterId,
  splitCharacterSpriteSheetFile,
  SplitSpriteTileResult,
  subscribeCustomCharacterLibrary,
  summarizeCustomCharacterLibraryForPrompt,
} from '../../services/customCharacterLibrary';
import { BlueprintVoiceProfile } from '../../services/mp4DirectorService';

const VOICE_PROFILE_OPTIONS: Array<{ id: BlueprintVoiceProfile; label: string }> = [
  { id: 'male_deep', label: 'Male Deep (Narrator / Mentor)' },
  { id: 'male_elder', label: 'Male Elder (Acharya / Senior)' },
  { id: 'male_youth', label: 'Male Youth (Hero / Student)' },
  { id: 'female_warm', label: 'Female Warm (Seeker / Story)' },
  { id: 'female_bright', label: 'Female Bright (Host / Energetic)' },
  { id: 'child_voice', label: 'Child Voice (Curious Kid)' },
];

const SHEET_GRID_OPTIONS: Array<{ id: string; label: string; cols: number; rows: number }> = [
  { id: '4x2', label: '4×2 (8 Poses)', cols: 4, rows: 2 },
  { id: '2x4', label: '2×4 (8 Poses)', cols: 2, rows: 4 },
  { id: '3x2', label: '3×2 (6 Poses)', cols: 3, rows: 2 },
  { id: '2x2', label: '2×2 (4 Poses)', cols: 2, rows: 2 },
];

interface EditableSplitTile extends SplitSpriteTileResult {
  selected: boolean;
}

interface CustomCharacterLibraryPanelProps {
  initialUploadMode?: 'single' | 'sheet';
  onNotice?: (msg: string) => void;
}

export function CustomCharacterLibraryPanel({
  initialUploadMode = 'single',
  onNotice,
}: CustomCharacterLibraryPanelProps) {
  const [library, setLibrary] = useState<CustomCharacterSpriteEntry[]>(() =>
    loadCustomCharacterLibrary(),
  );
  const [uploadMode, setUploadMode] = useState<'single' | 'sheet'>(initialUploadMode);
  const [name, setName] = useState('');
  const [characterId, setCharacterId] = useState('');
  const [idManuallyEdited, setIdManuallyEdited] = useState(false);
  const [defaultScale, setDefaultScale] = useState(1.0);
  const [voiceProfile, setVoiceProfile] = useState<BlueprintVoiceProfile>('male_youth');

  // Background cleanup controls (works for both single sprite & 8-pose sheet)
  const [removeSolidBg, setRemoveSolidBg] = useState(true);
  const [bgTolerance, setBgTolerance] = useState(34);

  // Single sprite state
  const [lastSingleFile, setLastSingleFile] = useState<File | null>(null);
  const [pendingSprite, setPendingSprite] = useState<{
    spriteUrl: string;
    sizeBytes: number;
    width: number;
    height: number;
    backgroundCleaned?: boolean;
  } | null>(null);

  // Multi-pose sprite sheet splitter state
  const [sheetGridId, setSheetGridId] = useState<string>('4x2');
  const [poseTemplateId, setPoseTemplateId] = useState<PoseSlotTemplateId>('universal_creator');
  const [lastSheetFile, setLastSheetFile] = useState<File | null>(null);
  const [splitTiles, setSplitTiles] = useState<EditableSplitTile[]>([]);

  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const spriteInputRef = useRef<HTMLInputElement | null>(null);
  const sheetInputRef = useRef<HTMLInputElement | null>(null);
  const importJsonInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setUploadMode(initialUploadMode);
  }, [initialUploadMode]);

  useEffect(() => {
    const unsub = subscribeCustomCharacterLibrary(() => {
      setLibrary(loadCustomCharacterLibrary());
    });
    return unsub;
  }, []);

  const flashNotice = (msg: string) => {
    setErrorMsg(null);
    onNotice?.(msg);
  };

  const copyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      flashNotice(`Copied ${label}`);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 2000);
    } catch {
      setErrorMsg('Clipboard blocked by browser. Please copy manually.');
    }
  };

  const processSingleFile = async (
    file: File,
    cleanBg: boolean,
    tolerance: number,
    announce: boolean,
  ) => {
    setProcessing(true);
    setErrorMsg(null);
    try {
      const compressed = await compressCharacterSpriteFile(file, {
        removeSolidBackground: cleanBg,
        bgTolerance: tolerance,
      });
      setPendingSprite(compressed);
      if (!name.trim()) {
        const cleanBase = file.name.replace(/\.(png|webp|jpe?g)$/i, '').replace(/[_\-]+/g, ' ').trim();
        setName(cleanBase || 'Custom Character');
        if (!idManuallyEdited) {
          setCharacterId(slugifyCharacterId(cleanBase || 'custom_character'));
        }
      }
      if (announce) {
        flashNotice(
          `Compressed under 400KB (${Math.round(compressed.sizeBytes / 1024)} KB${compressed.backgroundCleaned ? ', BG cleaned' : ''})`,
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not process sprite file.');
    } finally {
      setProcessing(false);
    }
  };

  const processSheetFile = async (
    file: File,
    gridId: string,
    templateId: PoseSlotTemplateId,
    cleanBg: boolean,
    tolerance: number,
    announce: boolean,
  ) => {
    const grid = SHEET_GRID_OPTIONS.find((g) => g.id === gridId) || SHEET_GRID_OPTIONS[0];
    const template = POSE_SLOT_TEMPLATES[templateId] || POSE_SLOT_TEMPLATES.universal_creator;
    setProcessing(true);
    setErrorMsg(null);
    try {
      const tiles = await splitCharacterSpriteSheetFile(file, {
        cols: grid.cols,
        rows: grid.rows,
        removeSolidBackground: cleanBg,
        bgTolerance: tolerance,
        poseSlots: template.slots,
      });
      setSplitTiles(tiles.map((t) => ({ ...t, selected: true })));
      if (!name.trim()) {
        const cleanBase = file.name
          .replace(/\.(png|webp|jpe?g)$/i, '')
          .replace(/sheet|poses|8pose|4pose|grid/gi, '')
          .replace(/[_\-]+/g, ' ')
          .trim();
        setName(cleanBase || 'Custom Hero');
        if (!idManuallyEdited) {
          setCharacterId(slugifyCharacterId(cleanBase || 'custom_hero'));
        }
      }
      if (announce) {
        flashNotice(`Auto-cropped ${tiles.length} pose sprite(s) safely under 400KB each`);
      }
    } catch (err) {
      setSplitTiles([]);
      setErrorMsg(err instanceof Error ? err.message : 'Could not split sprite sheet.');
    } finally {
      setProcessing(false);
    }
  };

  const handleSpriteUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLastSingleFile(file);
    await processSingleFile(file, removeSolidBg, bgTolerance, true);
  };

  const handleSheetUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLastSheetFile(file);
    await processSheetFile(file, sheetGridId, poseTemplateId, removeSolidBg, bgTolerance, true);
  };

  const handleReprocessCurrent = (
    nextGridId: string,
    nextTemplateId: PoseSlotTemplateId,
    nextRemoveBg: boolean,
    nextTolerance: number,
  ) => {
    if (uploadMode === 'sheet' && lastSheetFile) {
      void processSheetFile(lastSheetFile, nextGridId, nextTemplateId, nextRemoveBg, nextTolerance, false);
    } else if (uploadMode === 'single' && lastSingleFile) {
      void processSingleFile(lastSingleFile, nextRemoveBg, nextTolerance, false);
    }
  };

  const handleSaveSprite = () => {
    if (!pendingSprite) {
      setErrorMsg('Upload an original PNG, WebP, or JPG character image first.');
      return;
    }
    const displayName = name.trim() || 'Custom Character';
    const finalId = slugifyCharacterId(characterId.trim() || displayName);
    const res = saveCustomCharacterSprite({
      characterId: finalId,
      name: displayName,
      spriteUrl: pendingSprite.spriteUrl,
      sizeBytes: pendingSprite.sizeBytes,
      width: pendingSprite.width,
      height: pendingSprite.height,
      defaultScale,
      voiceProfile,
    });
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not save custom character.');
      return;
    }
    saveActiveCustomCharacterOverrideId(finalId);
    setPendingSprite(null);
    setLastSingleFile(null);
    setName('');
    setCharacterId('');
    setIdManuallyEdited(false);
    setDefaultScale(1.0);
    flashNotice(`Saved & activated "${displayName}" (ID: ${finalId})`);
  };

  const handleSaveSelectedPoses = () => {
    const chosen = splitTiles.filter((t) => t.selected);
    if (chosen.length === 0) {
      setErrorMsg('Select at least one cropped pose tile to save.');
      return;
    }
    const baseName = name.trim() || 'Custom Hero';
    const baseId = slugifyCharacterId(characterId.trim() || baseName);
    const entries = chosen.map((tile) => {
      const cleanSuffix = slugifyCharacterId(tile.poseSuffix || `pose_${tile.index + 1}`);
      return {
        characterId: `${baseId}_${cleanSuffix}`,
        name: `${baseName} (${cleanSuffix})`,
        spriteUrl: tile.spriteUrl,
        sizeBytes: tile.sizeBytes,
        width: tile.width,
        height: tile.height,
        defaultScale,
        voiceProfile,
      };
    });
    const res = saveMultipleCustomCharacterSprites(entries);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not save selected pose sprites.');
      return;
    }
    saveActiveCustomCharacterOverrideId(baseId);
    setSplitTiles([]);
    setLastSheetFile(null);
    setName('');
    setCharacterId('');
    setIdManuallyEdited(false);
    setDefaultScale(1.0);
    flashNotice(`Saved & activated ${res.savedCount} poses for "${baseName}" (ID: "${baseId}")`);
  };

  const handleExportLibrary = () => {
    const json = exportCustomCharacterLibraryJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omniflow-custom-characters-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flashNotice(`Exported ${library.length} custom character(s)`);
  };

  const handleImportLibrary = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const res = importCustomCharacterLibraryJson(text);
      if (!res.ok) {
        setErrorMsg(res.error || 'Import failed.');
        return;
      }
      flashNotice(`Imported ${res.importedCount} custom character(s)`);
    } catch {
      setErrorMsg('Could not read imported JSON file.');
    }
  };

  const selectedTileCount = splitTiles.filter((t) => t.selected).length;
  const previewBaseId = slugifyCharacterId(characterId.trim() || name.trim() || 'custom_hero');
  const groupedPosePacks = summarizeCustomCharacterLibraryForPrompt().filter(
    (g) => g.poses.length >= 2,
  );

  return (
    <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
      {/* Copyright-Free & Originality Notice Banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
        <div className="text-[11px] leading-relaxed text-emerald-100">
          <span className="font-bold text-emerald-300">Originality &amp; Copyright-Free Notice: </span>
          Upload only original self-created transparent PNG/WebP sprites or 8-pose sprite sheets.
          Never upload copyrighted or trademarked characters. All 10 built-in OmniFlow presets are
          100% original procedural artworks.
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Column: Single Sprite OR 8-Pose Sprite Sheet Auto-Splitter */}
        <div className="space-y-3 lg:col-span-5">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3.5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {uploadMode === 'sheet' ? (
                  <Grid2x2 className="h-4 w-4 text-amber-400" />
                ) : (
                  <ImageIcon className="h-4 w-4 text-amber-400" />
                )}
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  {uploadMode === 'sheet'
                    ? '4/8-Pose Sprite Sheet Auto-Splitter'
                    : 'Upload Single 2D Sprite'}
                </h3>
              </div>
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-300">
                Auto &lt; 400KB
              </span>
            </div>

            {/* Mode Switcher */}
            <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 p-1">
              <button
                type="button"
                onClick={() => {
                  setUploadMode('single');
                  setErrorMsg(null);
                }}
                className={`rounded-md px-2.5 py-1.5 text-[11px] font-bold transition ${
                  uploadMode === 'single'
                    ? 'bg-amber-400 text-zinc-950'
                    : 'text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                Single Sprite
              </button>
              <button
                type="button"
                onClick={() => {
                  setUploadMode('sheet');
                  setErrorMsg(null);
                }}
                className={`rounded-md px-2.5 py-1.5 text-[11px] font-bold transition ${
                  uploadMode === 'sheet'
                    ? 'bg-amber-400 text-zinc-950'
                    : 'text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                4/8-Pose Sheet Splitter
              </button>
            </div>

            {uploadMode === 'sheet' && (
              <div className="mb-2.5 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {SHEET_GRID_OPTIONS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setSheetGridId(g.id);
                        handleReprocessCurrent(g.id, poseTemplateId, removeSolidBg, bgTolerance);
                      }}
                      className={`rounded-md border px-2 py-1 text-[10px] font-semibold transition ${
                        sheetGridId === g.id
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                          : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                    Pose Slot Template
                  </span>
                  <select
                    value={poseTemplateId}
                    onChange={(e) => {
                      const nextTpl = e.target.value as PoseSlotTemplateId;
                      setPoseTemplateId(nextTpl);
                      const slots = POSE_SLOT_TEMPLATES[nextTpl].slots;
                      if (splitTiles.length > 0) {
                        setSplitTiles((prev) =>
                          prev.map((tile, i) => ({
                            ...tile,
                            poseSuffix: slots[i] || `pose_${i + 1}`,
                          })),
                        );
                      }
                    }}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px] text-white"
                  >
                    {(Object.keys(POSE_SLOT_TEMPLATES) as PoseSlotTemplateId[]).map((tplKey) => (
                      <option key={tplKey} value={tplKey}>
                        {POSE_SLOT_TEMPLATES[tplKey].label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            {/* Background Cleanup Controls */}
            <div className="mb-3 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-2">
              <label className="flex cursor-pointer items-center justify-between gap-2 text-[11px] text-zinc-200">
                <span className="font-semibold">Auto-clean solid background (if not transparent)</span>
                <input
                  type="checkbox"
                  checked={removeSolidBg}
                  onChange={(e) => {
                    const nextVal = e.target.checked;
                    setRemoveSolidBg(nextVal);
                    handleReprocessCurrent(sheetGridId, poseTemplateId, nextVal, bgTolerance);
                  }}
                  className="h-3.5 w-3.5 accent-amber-400"
                />
              </label>
              {removeSolidBg && (
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="text-[10px] text-zinc-400">Edge Tolerance</span>
                  <input
                    type="range"
                    min={14}
                    max={64}
                    step={2}
                    value={bgTolerance}
                    onChange={(e) => {
                      const nextTol = Number(e.target.value);
                      setBgTolerance(nextTol);
                      handleReprocessCurrent(sheetGridId, poseTemplateId, removeSolidBg, nextTol);
                    }}
                    className="flex-1 accent-cyan-400"
                  />
                  <span className="w-7 text-right font-mono text-[10px] text-cyan-300">
                    {bgTolerance}
                  </span>
                </div>
              )}
            </div>

            {uploadMode === 'single' ? (
              <>
                <input
                  ref={spriteInputRef}
                  type="file"
                  accept=".png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg"
                  onChange={(e) => void handleSpriteUpload(e)}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={processing}
                  onClick={() => spriteInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-amber-400/50 bg-zinc-950/80 px-4 py-4 text-center transition hover:border-amber-300 hover:bg-zinc-900 disabled:opacity-60"
                >
                  {pendingSprite ? (
                    <div className="flex flex-col items-center gap-2">
                      <div className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-lg border border-zinc-700 bg-[radial-gradient(#3f3f46_1px,transparent_1px)] [background-size:10px_10px] p-1">
                        <img
                          src={pendingSprite.spriteUrl}
                          alt="Uploaded character preview"
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-300">
                        Ready: {pendingSprite.width}x{pendingSprite.height}px ·{' '}
                        {Math.round(pendingSprite.sizeBytes / 1024)} KB (Click to replace)
                      </span>
                    </div>
                  ) : (
                    <>
                      <Upload className="h-5 w-5 text-amber-400" />
                      <span className="text-xs font-bold text-white">
                        {processing ? 'Processing Sprite...' : 'Select Original PNG / WebP / JPG Sprite'}
                      </span>
                      <span className="text-[10px] text-zinc-400">
                        Auto-erases solid backdrop · Cropped bottom-flush at footY
                      </span>
                    </>
                  )}
                </button>
              </>
            ) : (
              <>
                <input
                  ref={sheetInputRef}
                  type="file"
                  accept=".png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg"
                  onChange={(e) => void handleSheetUpload(e)}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={processing}
                  onClick={() => sheetInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-cyan-400/50 bg-zinc-950/80 px-4 py-4 text-center transition hover:border-cyan-300 hover:bg-zinc-900 disabled:opacity-60"
                >
                  <Grid2x2 className="h-5 w-5 text-cyan-300" />
                  <span className="text-xs font-bold text-white">
                    {processing
                      ? 'Splitting & Cropping Poses...'
                      : splitTiles.length > 0
                        ? `Loaded ${splitTiles.length} Poses (Click to upload another sheet)`
                        : 'Select 2×2 / 4×2 / 2×4 Pose Sheet (PNG / WebP / JPG)'}
                  </span>
                  <span className="text-[10px] text-zinc-400">
                    Auto-slices grid, erases solid background &amp; activates poses for MP4 renders
                  </span>
                </button>

                {splitTiles.length > 0 && (
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    {splitTiles.map((tile, idx) => (
                      <div
                        key={tile.index}
                        className={`rounded-lg border p-2 transition ${
                          tile.selected
                            ? 'border-cyan-500/45 bg-zinc-950/90'
                            : 'border-zinc-800 bg-zinc-950/40 opacity-55'
                        }`}
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-1">
                          <label className="flex cursor-pointer items-center gap-1 text-[10px] font-semibold text-zinc-200">
                            <input
                              type="checkbox"
                              checked={tile.selected}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setSplitTiles((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, selected: checked } : item,
                                  ),
                                );
                              }}
                              className="h-3 w-3 accent-cyan-400"
                            />
                            <span>#{idx + 1}</span>
                          </label>
                          <span className="text-[9px] text-zinc-400">
                            {Math.round(tile.sizeBytes / 1024)} KB
                          </span>
                        </div>
                        <div className="mb-1.5 flex h-20 items-center justify-center overflow-hidden rounded border border-zinc-800 bg-[radial-gradient(#3f3f46_1px,transparent_1px)] [background-size:8px_8px] p-1">
                          <img
                            src={tile.spriteUrl}
                            alt={`Pose ${tile.poseSuffix}`}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                        <input
                          type="text"
                          value={tile.poseSuffix}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSplitTiles((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, poseSuffix: val } : item,
                              ),
                            );
                          }}
                          className="w-full rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200 focus:border-cyan-400 focus:outline-none"
                          placeholder="pose suffix"
                        />
                        <div className="mt-0.5 truncate font-mono text-[9px] text-zinc-500">
                          {previewBaseId}_{slugifyCharacterId(tile.poseSuffix || `pose_${idx + 1}`)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            <div className="mt-3 space-y-2.5">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-zinc-300">Display Name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setName(val);
                    if (!idManuallyEdited) {
                      setCharacterId(slugifyCharacterId(val));
                    }
                  }}
                  placeholder="e.g. Host Maya, Mentor Kabir, Speaker Raj"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-zinc-300">
                  {uploadMode === 'sheet'
                    ? 'Base Character ID (poses save as <id>_idle, <id>_speaking...)'
                    : 'Custom Character ID (for JSON & Free AI)'}
                </span>
                <input
                  type="text"
                  value={characterId}
                  onChange={(e) => {
                    setIdManuallyEdited(true);
                    setCharacterId(e.target.value);
                  }}
                  placeholder="e.g. hero_kabir"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-cyan-200 placeholder:text-zinc-500 focus:border-cyan-400 focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="flex items-center justify-between text-[11px] font-semibold text-zinc-300">
                    <span>Default Scale</span>
                    <span className="font-mono text-amber-300">{defaultScale.toFixed(2)}x</span>
                  </span>
                  <input
                    type="range"
                    min={0.4}
                    max={2.5}
                    step={0.05}
                    value={defaultScale}
                    onChange={(e) => setDefaultScale(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                  <span className="block text-[10px] text-zinc-500">0.40 small — 1.00 standard — 2.50 giant</span>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-zinc-300">Locked Voice</span>
                  <select
                    value={voiceProfile}
                    onChange={(e) => setVoiceProfile(e.target.value as BlueprintVoiceProfile)}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[11px] text-white"
                  >
                    {VOICE_PROFILE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {errorMsg && (
                <div className="flex items-start gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {uploadMode === 'single' ? (
                <button
                  type="button"
                  onClick={handleSaveSprite}
                  disabled={!pendingSprite || processing}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save to Custom Character Library</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSaveSelectedPoses}
                  disabled={selectedTileCount === 0 || processing}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-cyan-400 px-3 py-2 text-xs font-bold text-zinc-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>
                    Save {selectedTileCount} Selected Pose{selectedTileCount === 1 ? '' : 's'} to Library
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Saved Gallery + Built-In 10 Original Studio Presets */}
        <div className="space-y-4 lg:col-span-7">
          {/* Saved Custom Character Gallery */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3.5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                  Saved Custom Character Library ({library.length})
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Auto-saved locally · Pose packs (<code className="text-cyan-300">id_speaking</code>,{' '}
                  <code className="text-cyan-300">id_pointing</code>) switch automatically per shot
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  ref={importJsonInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleImportLibrary(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => importJsonInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-800"
                >
                  <Upload className="h-3 w-3" />
                  <span>Import JSON</span>
                </button>
                <button
                  type="button"
                  disabled={library.length === 0}
                  onClick={handleExportLibrary}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                >
                  <Download className="h-3 w-3" />
                  <span>Export JSON</span>
                </button>
              </div>
            </div>

            {groupedPosePacks.length > 0 && (
              <div className="mb-3 space-y-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  Active Multi-Pose Character Packs (Auto Audio Talk-Swap Enabled)
                </div>
                <div className="flex flex-wrap gap-2">
                  {groupedPosePacks.map((pack) => {
                    const baseSnippet = JSON.stringify(
                      {
                        characterId: pack.characterId,
                        name: pack.name,
                        role: 'educator',
                        position: 'center',
                        action: 'speaking',
                        scale: pack.defaultScale,
                        voiceProfile: pack.voiceProfile,
                      },
                      null,
                      2,
                    );
                    return (
                      <button
                        key={pack.characterId}
                        type="button"
                        onClick={() =>
                          void copyText(
                            `pack-${pack.characterId}`,
                            baseSnippet,
                            `${pack.name} Base Pack JSON`,
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/45 bg-zinc-950/90 px-2.5 py-1 text-[10px] font-semibold text-amber-200 transition hover:bg-zinc-900"
                      >
                        {copiedKey === `pack-${pack.characterId}` ? (
                          <CheckCircle2 className="h-3 w-3 text-emerald-300" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>
                          Copy Base ID: <code className="text-cyan-300">{pack.characterId}</code> (
                          {pack.poses.length} poses)
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {library.length === 0 ? (
              <div className="rounded-lg border border-zinc-800/90 bg-zinc-950/60 px-4 py-6 text-center text-xs text-zinc-400">
                No custom PNG/WebP sprites saved yet. Upload an original single sprite or 8-pose
                sprite sheet on the left to reuse it across shots and videos via JSON or Free AI.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {library.map((entry) => {
                  const snippet = JSON.stringify(
                    {
                      characterId: entry.characterId,
                      name: entry.name,
                      role: 'seeker',
                      position: 'center',
                      scale: entry.defaultScale,
                      voiceProfile: entry.voiceProfile || 'male_youth',
                    },
                    null,
                    2,
                  );
                  return (
                    <div
                      key={entry.characterId}
                      className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/80 p-2.5"
                    >
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-zinc-700 bg-[radial-gradient(#3f3f46_1px,transparent_1px)] [background-size:8px_8px] p-1">
                        <img
                          src={entry.spriteUrl}
                          alt={entry.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold text-white">{entry.name}</div>
                        <div className="truncate font-mono text-[10px] text-cyan-300">
                          id: {entry.characterId}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-400">
                          <span>{Math.round(entry.sizeBytes / 1024)} KB</span>
                          <span>·</span>
                          <span>{entry.defaultScale.toFixed(2)}x</span>
                          {entry.voiceProfile && (
                            <>
                              <span>·</span>
                              <span>{entry.voiceProfile}</span>
                            </>
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(`json-${entry.characterId}`, snippet, `${entry.name} JSON`)
                            }
                            className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-500/20"
                          >
                            {copiedKey === `json-${entry.characterId}` ? (
                              <CheckCircle2 className="h-3 w-3 text-emerald-300" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span>Copy JSON</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              deleteCustomCharacterSprite(entry.characterId);
                              flashNotice(`Removed "${entry.name}"`);
                            }}
                            className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/20"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 10 Built-In Original Studio-Grade Layered Character Presets */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3.5">
            <div className="mb-2.5 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-400" />
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  10 Built-in Original Character Presets (JSON characterPreset)
                </h3>
                <p className="text-[11px] text-zinc-400">
                  100% original, non-trademarked procedural designs · Click any preset to copy its
                  JSON snippet
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {CHARACTER_PRESET_CATALOG.map((preset) => {
                const snippet = JSON.stringify(
                  {
                    characterId: preset.id,
                    characterPreset: preset.id,
                    name: preset.label,
                    role: preset.spec.role || 'educator',
                    position: 'center',
                    scale: preset.spec.scale || 1.0,
                  },
                  null,
                  2,
                );
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => void copyText(`preset-${preset.id}`, snippet, preset.id)}
                    className="flex items-start justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 p-2.5 text-left transition hover:border-amber-400/50 hover:bg-zinc-900"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ backgroundColor: preset.accent }}
                        />
                        <span className="truncate text-xs font-bold text-white">{preset.label}</span>
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-amber-300/90">
                        {preset.id}
                      </div>
                      <p className="mt-0.5 text-[10px] leading-snug text-zinc-400">
                        {preset.tagline}
                      </p>
                    </div>
                    <span className="mt-0.5 shrink-0 text-zinc-400">
                      {copiedKey === `preset-${preset.id}` ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
