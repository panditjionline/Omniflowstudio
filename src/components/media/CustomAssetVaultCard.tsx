import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Copy,
  Database,
  Download,
  FileArchive,
  FolderUp,
  Grid2x2,
  Image as ImageIcon,
  Music,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, DragEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearCustomAssetVault,
  clearVaultPromptSelection,
  CustomAssetVaultBatchProgress,
  CustomAssetVaultDomain,
  CustomAssetVaultItem,
  CustomAssetVaultSubCategory,
  deleteCustomAssetVaultItem,
  exportCustomAssetVaultJson,
  exportPortableProjectBundleZip,
  getCachedCustomAssetVaultItems,
  getSelectedVaultPromptKeys,
  hydrateCustomAssetVaultFromDb,
  importPortableProjectBundleZip,
  importSmartArchiveOrFilesToVault,
  isCustomAssetVaultEnabled,
  recategorizeCustomAssetVaultItem,
  resolveVaultItemDomain,
  resolveVaultItemSubCategory,
  setCustomAssetVaultEnabled,
  setVaultItemsPromptSelection,
  subscribeCustomAssetVault,
  toggleVaultItemPromptSelection,
  VAULT_2D_SUBCATEGORIES,
  VAULT_3D_SUBCATEGORIES,
} from '../../services/customAssetVaultService';
import { CharacterDnaStudioModal } from './CharacterDnaStudioModal';

interface CustomAssetVaultCardProps {
  onNotice?: (message: string) => void;
  className?: string;
  activeBlueprint?: unknown;
  onImportBundleBlueprint?: (blueprint: unknown) => void;
}

const ALL_SUBCATEGORIES = [...VAULT_2D_SUBCATEGORIES, ...VAULT_3D_SUBCATEGORIES];

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function CustomAssetVaultCard({
  onNotice,
  className = '',
  activeBlueprint,
  onImportBundleBlueprint,
}: CustomAssetVaultCardProps) {
  const [vaultEnabled, setVaultEnabled] = useState<boolean>(() => isCustomAssetVaultEnabled());
  const [items, setItems] = useState<CustomAssetVaultItem[]>(() =>
    isCustomAssetVaultEnabled() ? getCachedCustomAssetVaultItems() : [],
  );
  const [selectedKeys, setSelectedKeys] = useState<string[]>(() => getSelectedVaultPromptKeys());
  const [activeDomain, setActiveDomain] = useState<CustomAssetVaultDomain>('2d');
  const [activeSubCat, setActiveSubCat] = useState<'all' | CustomAssetVaultSubCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [importingProgress, setImportingProgress] = useState<CustomAssetVaultBatchProgress | null>(
    null,
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [confirmClearArmed, setConfirmClearArmed] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [spriteModalOpen, setSpriteModalOpen] = useState(false);

  const multiFileInputRef = useRef<HTMLInputElement | null>(null);
  const bundleInputRef = useRef<HTMLInputElement | null>(null);

  const syncVaultState = useCallback(() => {
    const enabled = isCustomAssetVaultEnabled();
    setVaultEnabled(enabled);
    setItems(enabled ? [...getCachedCustomAssetVaultItems()] : []);
    setSelectedKeys(enabled ? getSelectedVaultPromptKeys() : []);
  }, []);

  useEffect(() => {
    // Strictly skip IndexedDB reads when Use Vault Assets is OFF (default).
    if (isCustomAssetVaultEnabled()) {
      void hydrateCustomAssetVaultFromDb(true).then(() => {
        syncVaultState();
      });
    }
    const unsub = subscribeCustomAssetVault(syncVaultState);
    return unsub;
  }, [syncVaultState]);

  useEffect(() => {
    if (!confirmClearArmed) return;
    const t = window.setTimeout(() => setConfirmClearArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmClearArmed]);

  const showToast = useCallback(
    (msg: string) => {
      setToastMsg(msg);
      onNotice?.(msg);
    },
    [onNotice],
  );

  const handleToggleVault = (nextEnabled: boolean) => {
    setCustomAssetVaultEnabled(nextEnabled);
    setVaultEnabled(nextEnabled);
    if (nextEnabled) {
      void hydrateCustomAssetVaultFromDb(true).then(() => {
        syncVaultState();
      });
    } else {
      syncVaultState();
    }
    showToast(
      nextEnabled
        ? 'Use Vault Assets: ON — local 2D/2.5D & 3D Vault assets unlocked for rendering, prompts, and portable bundles.'
        : 'Use Vault Assets: OFF — 100% Pure-JSON mode (all Vault reads, metadata, IDs & rules stripped).',
    );
  };

  const runSmartImport = async (files: FileList | File[]) => {
    const fileArray = Array.from(files || []);
    if (fileArray.length === 0) return;

    if (!isCustomAssetVaultEnabled()) {
      setCustomAssetVaultEnabled(true);
      setVaultEnabled(true);
    }

    setImportingProgress({
      processedFiles: 0,
      totalFiles: fileArray.length,
      percentage: 0,
      message: `Scanning ${fileArray.length} item(s)...`,
      charactersImported: 0,
      propsImported: 0,
      backgroundsImported: 0,
    });

    const summary = await importSmartArchiveOrFilesToVault(fileArray, (prog) => {
      setImportingProgress(prog);
    });

    setImportingProgress(null);
    syncVaultState();

    const parts: string[] = [];
    if (summary.charactersImported + summary.propsImported + summary.backgroundsImported > 0) {
      parts.push(
        `${summary.charactersImported} char · ${summary.propsImported} prop · ${summary.backgroundsImported} bg`,
      );
    }
    if (summary.media2dImported) parts.push(`${summary.media2dImported} 2D media`);
    if (summary.audioImported) parts.push(`${summary.audioImported} audio`);
    if (summary.assets3dImported) parts.push(`${summary.assets3dImported} 3D`);
    if (summary.skippedFiles) parts.push(`${summary.skippedFiles} skipped`);
    const warnSuffix =
      summary.warnings && summary.warnings.length > 0
        ? ` · ${summary.warnings.length} warning(s)`
        : '';
    showToast(
      `Imported ${summary.totalAssetsImported} assets (${parts.join(' · ') || 'none'})${warnSuffix}.`,
    );
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      void runSmartImport(files);
    }
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      void runSmartImport(e.dataTransfer.files);
    }
  };

  const handleExportVault = () => {
    const json = exportCustomAssetVaultJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omniflow-custom-asset-vault-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${items.length} assets from Custom Asset Vault (.json).`);
  };

  const handleExportBundle = async () => {
    const blueprint = activeBlueprint ?? {
      schemaVersion: 'omniflow-master-blueprint-v5',
      shots: [],
    };
    const res = await exportPortableProjectBundleZip(blueprint);
    const url = URL.createObjectURL(res.zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omniflow-project-bundle-${new Date().toISOString().slice(0, 10)}.zip`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(
      `Exported portable bundle (.zip) with ${res.packedAssetCount} referenced Vault asset(s).`,
    );
  };

  const handleImportBundle = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await importPortableProjectBundleZip(file);
      syncVaultState();
      if (onImportBundleBlueprint) {
        onImportBundleBlueprint(res.blueprint);
      }
      showToast(
        `Imported bundle (.zip) — restored ${res.restoredAssetCount} Vault asset(s)${
          res.warnings.length > 0 ? ` (${res.warnings.length} warning(s))` : ''
        }.`,
      );
    } catch {
      showToast('Could not read portable bundle (.zip); missing blueprint.json.');
    }
  };

  const handleClearVault = async () => {
    if (!confirmClearArmed) {
      setConfirmClearArmed(true);
      return;
    }
    setConfirmClearArmed(false);
    await clearCustomAssetVault();
    syncVaultState();
    showToast('Cleared all items from Custom Asset Vault (IndexedDB).');
  };

  const handleCopyAssetRef = async (item: CustomAssetVaultItem) => {
    const domain = resolveVaultItemDomain(item);
    const snippet =
      domain === '3d'
        ? JSON.stringify({ vaultAssetId: item.id }, null, 2)
        : item.category === 'backgrounds'
          ? JSON.stringify({ backgroundAssetRef: item.id }, null, 2)
          : item.category === 'characters'
            ? JSON.stringify({ characterId: item.id, assetRef: item.id }, null, 2)
            : JSON.stringify({ assetRef: item.id }, null, 2);
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedKey(item.compositeKey);
      window.setTimeout(() => {
        setCopiedKey((cur) => (cur === item.compositeKey ? null : cur));
      }, 1800);
      showToast(`Copied ref "${item.id}".`);
    } catch {
      showToast(`Asset ref key: ${item.id}`);
    }
  };

  const handleRecategorize = async (
    item: CustomAssetVaultItem,
    nextSub: CustomAssetVaultSubCategory,
  ) => {
    const nextDomain: CustomAssetVaultDomain = nextSub.startsWith('3d_') ? '3d' : '2d';
    await recategorizeCustomAssetVaultItem(item.compositeKey, nextDomain, nextSub);
    syncVaultState();
    showToast(`Moved "${item.label}" to ${nextDomain.toUpperCase()} / ${nextSub}.`);
  };

  const domainCounts = useMemo(() => {
    let d2 = 0;
    let d3 = 0;
    for (const it of items) {
      if (resolveVaultItemDomain(it) === '3d') d3 += 1;
      else d2 += 1;
    }
    return { d2, d3 };
  }, [items]);

  const subCatOptions =
    activeDomain === '3d' ? VAULT_3D_SUBCATEGORIES : VAULT_2D_SUBCATEGORIES;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      if (resolveVaultItemDomain(it) !== activeDomain) return false;
      const sub = resolveVaultItemSubCategory(it);
      if (activeSubCat !== 'all' && sub !== activeSubCat) return false;
      if (!q) return true;
      return (
        it.id.toLowerCase().includes(q) ||
        it.label.toLowerCase().includes(q) ||
        it.sourceFile.toLowerCase().includes(q)
      );
    });
  }, [items, activeDomain, activeSubCat, searchQuery]);

  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);

  return (
    <>
      <div
        className={`space-y-3 rounded-xl border p-3.5 transition-colors ${
          vaultEnabled
            ? 'border-emerald-500/45 bg-emerald-950/15'
            : 'border-zinc-800 bg-zinc-950/85'
        } ${className}`}
      >
        {/* Header + Master Use Vault Assets ON | OFF Switch */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Database
                className={`h-4 w-4 shrink-0 ${
                  vaultEnabled ? 'text-emerald-400' : 'text-zinc-400'
                }`}
              />
              <h3 className="text-xs font-semibold text-zinc-100">
                Use Vault Assets (Local 2D/2.5D &amp; 3D)
              </h3>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400 tabular-nums">
              <span className={vaultEnabled ? 'font-medium text-emerald-300' : 'text-zinc-300'}>
                {vaultEnabled ? 'ON — Vault Active' : 'OFF — Pure JSON Only'}
              </span>
              {vaultEnabled && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{domainCounts.d2} 2D/2.5D</span>
                  <span aria-hidden="true">·</span>
                  <span>{domainCounts.d3} 3D</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-violet-300">{selectedKeys.length} selected for AI</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Prominent Master Use Vault Assets ON | OFF Toggle */}
            <div
              role="group"
              aria-label="Use Vault Assets toggle"
              className="inline-flex shrink-0 items-center rounded-lg border border-zinc-700/90 bg-zinc-900 p-0.5 text-[11px]"
            >
              <button
                type="button"
                aria-pressed={vaultEnabled}
                onClick={() => handleToggleVault(true)}
                className={`min-h-[30px] rounded-md px-3 font-bold transition-colors whitespace-nowrap shrink-0 ${
                  vaultEnabled
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                ON
              </button>
              <button
                type="button"
                aria-pressed={!vaultEnabled}
                onClick={() => handleToggleVault(false)}
                className={`min-h-[30px] rounded-md px-3 font-bold transition-colors whitespace-nowrap shrink-0 ${
                  !vaultEnabled
                    ? 'bg-zinc-700 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                OFF
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSpriteModalOpen(true)}
              title="Import PNG sprite sheets into Custom Character Library"
              className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-medium text-zinc-200 transition-colors hover:border-zinc-500 hover:text-white whitespace-nowrap"
            >
              <Grid2x2 className="h-3.5 w-3.5 text-cyan-300" />
              <span>PNG Sprites</span>
            </button>
          </div>
        </div>

        {/* Mode explanation */}
        <p className="text-[11px] leading-snug text-zinc-400">
          {vaultEnabled
            ? 'Vault is ON: check assets to include their scanned metadata in the Master AI Prompt / omniflow-ai-master-context.json, or export a portable .zip bundle.'
            : 'Default OFF (100% Pure JSON): skips IndexedDB reads and omits all Vault asset metadata, IDs, and Vault rules from prompts and exports.'}
        </p>

        {/* Toast feedback */}
        {toastMsg && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-700/80 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-200">
            <span className="min-w-0 truncate">{toastMsg}</span>
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              aria-label="Dismiss vault message"
              className="shrink-0 text-zinc-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Vault Tabs, Smart ZIP Importer & Asset Manager (shown when Vault is ON) */}
        {vaultEnabled && (
          <>
            <input
              ref={multiFileInputRef}
              type="file"
              multiple
              accept=".zip,.json,.glb,.png,.webp,.jpg,.jpeg,.svg,.mp3,.wav,.ogg,.m4a"
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={bundleInputRef}
              type="file"
              accept=".zip,application/zip"
              onChange={(e) => void handleImportBundle(e)}
              className="hidden"
            />
            <div
              role="button"
              tabIndex={0}
              onClick={() => multiFileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  multiFileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-3 py-3 text-center transition-colors ${
                isDragging
                  ? 'border-emerald-400 bg-emerald-500/15 text-emerald-100'
                  : 'border-zinc-700 bg-zinc-900/60 text-zinc-300 hover:border-emerald-500/60 hover:bg-zinc-900'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <FolderUp className="h-4 w-4 text-emerald-400" />
                <span>Smart ZIP / Multi-File Auto-Importer</span>
              </div>
              <span className="text-[11px] text-zinc-400">
                Drop .zip packs, .glb 3D models, .json assets, PNG/WebP/SVG, or MP3/WAV audio · skips __MACOSX/README &amp; auto-scans 3D metadata
              </span>
            </div>

            {importingProgress && (
              <div className="space-y-1.5 rounded-lg border border-emerald-500/35 bg-zinc-900 px-3 py-2">
                <div className="flex items-center justify-between text-[11px] font-medium text-emerald-200 tabular-nums">
                  <span>{importingProgress.message}</span>
                  <span>{importingProgress.percentage}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all duration-150"
                    style={{ width: `${Math.max(4, importingProgress.percentage)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Domain Tabs: 2D / 2.5D Assets | 3D Assets */}
            <div className="space-y-2 border-t border-zinc-800/80 pt-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDomain('2d');
                      setActiveSubCat('all');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      activeDomain === '2d'
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>2D / 2.5D Assets ({domainCounts.d2})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDomain('3d');
                      setActiveSubCat('all');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      activeDomain === '3d'
                        ? 'bg-sky-500/20 text-sky-200'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Box className="h-3.5 w-3.5" />
                    <span>3D Assets ({domainCounts.d3})</span>
                  </button>
                </div>

                {/* Bundle & Backup Actions */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleExportBundle()}
                    className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 text-[11px] font-medium text-sky-200 hover:bg-sky-500/20 whitespace-nowrap"
                  >
                    <FileArchive className="h-3.5 w-3.5" />
                    <span>Export Bundle (.zip)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => bundleInputRef.current?.click()}
                    className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-medium text-zinc-200 hover:border-zinc-500 whitespace-nowrap"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Import Bundle</span>
                  </button>
                  <button
                    type="button"
                    disabled={items.length === 0}
                    onClick={handleExportVault}
                    className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-medium text-zinc-200 hover:border-zinc-500 disabled:opacity-40 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export JSON</span>
                  </button>
                  <button
                    type="button"
                    disabled={items.length === 0}
                    onClick={() => void handleClearVault()}
                    className={`inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium disabled:opacity-40 whitespace-nowrap ${
                      confirmClearArmed
                        ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-rose-500/50 hover:text-rose-200'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{confirmClearArmed ? 'Confirm Clear' : 'Clear'}</span>
                  </button>
                </div>
              </div>

              {/* Sub-Category Filters + Multi-Select Helpers */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setActiveSubCat('all')}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      activeSubCat === 'all'
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    All
                  </button>
                  {subCatOptions.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => setActiveSubCat(sc.id)}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        activeSubCat === sc.id
                          ? 'bg-zinc-800 text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>

                {filteredItems.length > 0 && (
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        setVaultItemsPromptSelection(
                          filteredItems.map((i) => i.compositeKey),
                          true,
                        )
                      }
                      className="text-violet-300 hover:text-violet-200 underline-offset-2 hover:underline"
                    >
                      Select Visible
                    </button>
                    {selectedKeys.length > 0 && (
                      <button
                        type="button"
                        onClick={() => clearVaultPromptSelection()}
                        className="text-zinc-400 hover:text-zinc-200 underline-offset-2 hover:underline"
                      >
                        Clear ({selectedKeys.length})
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Search Bar */}
              {items.length > 0 && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search ${activeDomain === '3d' ? '3D models & textures' : '2D/2.5D images, audio & characters'}...`}
                    className="min-h-[34px] w-full rounded-lg border border-zinc-800 bg-zinc-900 pl-8 pr-3 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              )}

              {/* Asset List */}
              {items.length === 0 ? (
                <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/40 px-3 py-3 text-center text-[11px] text-zinc-400">
                  Vault is empty. Drop a .zip pack, .glb model, .json file, PNG/WebP/SVG, or audio file above.
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/40 px-3 py-3 text-center text-[11px] text-zinc-400">
                  No assets in this {activeDomain.toUpperCase()} filter.
                </div>
              ) : (
                <div className="max-h-64 divide-y divide-zinc-800/80 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-900/50">
                  {filteredItems.slice(0, 120).map((item) => {
                    const isChecked = selectedSet.has(item.compositeKey);
                    const subCat = resolveVaultItemSubCategory(item);
                    const scan = item.scan3d;
                    return (
                      <div
                        key={item.compositeKey}
                        className="flex items-center justify-between gap-2.5 px-3 py-2 text-xs hover:bg-zinc-900/90"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleVaultItemPromptSelection(item.compositeKey)}
                            aria-label={`Include ${item.label} in AI Prompt`}
                            className="h-3.5 w-3.5 shrink-0 accent-violet-500"
                          />
                          {item.thumbnailDataUrl ? (
                            <img
                              src={item.thumbnailDataUrl}
                              alt={item.label}
                              className="h-8 w-8 shrink-0 rounded border border-zinc-700 bg-zinc-950 object-contain"
                            />
                          ) : subCat === 'audio' ? (
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-zinc-800 bg-zinc-950 text-amber-300">
                              <Music className="h-4 w-4" />
                            </div>
                          ) : activeDomain === '3d' ? (
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-zinc-800 bg-zinc-950 text-sky-300">
                              <Box className="h-4 w-4" />
                            </div>
                          ) : (
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-zinc-800 bg-zinc-950 text-emerald-300">
                              <ImageIcon className="h-4 w-4" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-medium text-zinc-100">{item.label}</span>
                              <span className="shrink-0 font-mono text-[10.5px] text-emerald-300/90">
                                {item.id}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-zinc-400 tabular-nums">
                              {item.widthPx && item.heightPx && (
                                <span>
                                  {item.widthPx}×{item.heightPx}px
                                  {item.hasAlpha ? ' · α' : ''}
                                </span>
                              )}
                              {item.durationSec !== undefined && (
                                <span>{item.durationSec}s</span>
                              )}
                              {scan && (
                                <>
                                  <span>{scan.triangleCount.toLocaleString()} tris</span>
                                  <span>·</span>
                                  <span>
                                    {scan.sizeMeters[0]}×{scan.sizeMeters[1]}×{scan.sizeMeters[2]}m
                                  </span>
                                  {scan.animations.length > 0 && (
                                    <>
                                      <span>·</span>
                                      <span>{scan.animations.length} clip(s)</span>
                                    </>
                                  )}
                                  {scan.bones.length > 0 && (
                                    <>
                                      <span>·</span>
                                      <span>{scan.bones.length} bones</span>
                                    </>
                                  )}
                                  {scan.morphTargets.length > 0 && (
                                    <>
                                      <span>·</span>
                                      <span>{scan.morphTargets.length} morphs</span>
                                    </>
                                  )}
                                </>
                              )}
                              {item.byteSize ? <span>· {formatBytes(item.byteSize)}</span> : null}
                              {!scan && !item.widthPx && !item.durationSec && (
                                <span>
                                  {item.shapeCount} {item.shapeCount === 1 ? 'item' : 'shapes'}
                                </span>
                              )}
                            </div>
                            {item.warnings && item.warnings.length > 0 && (
                              <div className="mt-0.5 flex items-center gap-1 text-[10px] text-amber-300">
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                                <span className="truncate">{item.warnings[0]}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <select
                            aria-label={`Category for ${item.label}`}
                            value={subCat}
                            onChange={(e) =>
                              void handleRecategorize(
                                item,
                                e.target.value as CustomAssetVaultSubCategory,
                              )
                            }
                            className="h-7 max-w-[112px] rounded border border-zinc-700 bg-zinc-950 px-1.5 text-[10px] text-zinc-300 focus:border-emerald-500 focus:outline-none"
                          >
                            {ALL_SUBCATEGORIES.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.id.startsWith('3d_') ? `3D: ${opt.label}` : `2D: ${opt.label}`}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void handleCopyAssetRef(item)}
                            title={`Copy ref snippet for ${item.id}`}
                            className="inline-flex h-7 items-center gap-1 rounded border border-zinc-700 bg-zinc-950 px-2 text-[10.5px] font-medium text-zinc-300 hover:border-zinc-500 hover:text-white"
                          >
                            {copiedKey === item.compositeKey ? (
                              <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span>{copiedKey === item.compositeKey ? 'Copied' : 'Ref'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void deleteCustomAssetVaultItem(item.compositeKey);
                              showToast(`Deleted "${item.label}" (${item.id}) from Vault.`);
                            }}
                            aria-label={`Delete ${item.label}`}
                            title="Delete from Vault"
                            className="inline-flex h-7 w-7 items-center justify-center rounded border border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-rose-500/40 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {spriteModalOpen && (
        <CharacterDnaStudioModal
          open={spriteModalOpen}
          onClose={() => setSpriteModalOpen(false)}
          initialTab="custom_2d_library"
          initialUploadMode="sheet"
        />
      )}
    </>
  );
}
