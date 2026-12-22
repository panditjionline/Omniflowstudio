import {
  CheckCircle2,
  Copy,
  Database,
  Download,
  FolderUp,
  Grid2x2,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ChangeEvent, DragEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  bulkImportFilesToAssetVault,
  clearCustomAssetVault,
  CustomAssetVaultBatchProgress,
  CustomAssetVaultCategory,
  CustomAssetVaultItem,
  deleteCustomAssetVaultItem,
  exportCustomAssetVaultJson,
  getCachedCustomAssetVaultItems,
  hydrateCustomAssetVaultFromDb,
  isCustomAssetVaultEnabled,
  setCustomAssetVaultEnabled,
  subscribeCustomAssetVault,
} from '../../services/customAssetVaultService';
import { CharacterDnaStudioModal } from './CharacterDnaStudioModal';

interface CustomAssetVaultCardProps {
  onNotice?: (message: string) => void;
  className?: string;
}

type VaultFilterTab = 'all' | CustomAssetVaultCategory;

const CATEGORY_LABELS: Record<CustomAssetVaultCategory, string> = {
  characters: 'Character',
  props: 'Prop',
  backgrounds: 'Background',
};

export function CustomAssetVaultCard({
  onNotice,
  className = '',
}: CustomAssetVaultCardProps) {
  const [vaultEnabled, setVaultEnabled] = useState<boolean>(() => isCustomAssetVaultEnabled());
  const [items, setItems] = useState<CustomAssetVaultItem[]>(() =>
    getCachedCustomAssetVaultItems(),
  );
  const [activeTab, setActiveTab] = useState<VaultFilterTab>('all');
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

  const syncVaultState = useCallback(() => {
    setVaultEnabled(isCustomAssetVaultEnabled());
    setItems([...getCachedCustomAssetVaultItems()]);
  }, []);

  useEffect(() => {
    void hydrateCustomAssetVaultFromDb().then(() => {
      syncVaultState();
    });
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
    showToast(
      nextEnabled
        ? 'Vault: ON — missing assetRef, characterId & backgroundAssetRef resolve from IndexedDB (current JSON always overrides same keys).'
        : 'Single JSON Only: OFF — rendering strictly from the active JSON without merging external vault assets.',
    );
  };

  const runBulkImport = async (files: FileList | File[]) => {
    const fileArray = Array.from(files || []);
    if (fileArray.length === 0) return;

    setImportingProgress({
      processedFiles: 0,
      totalFiles: fileArray.length,
      percentage: 0,
      message: `Importing 0/${fileArray.length} files...`,
      charactersImported: 0,
      propsImported: 0,
      backgroundsImported: 0,
    });

    const summary = await bulkImportFilesToAssetVault(fileArray, (prog) => {
      setImportingProgress(prog);
    });

    setImportingProgress(null);
    syncVaultState();

    if (summary.totalFiles === 0) {
      showToast('No valid .json files found in selection.');
      return;
    }

    const detailParts = [
      `${summary.charactersImported} char`,
      `${summary.propsImported} prop`,
      `${summary.backgroundsImported} bg`,
    ];
    const failNote = summary.failedFiles > 0 ? ` · ${summary.failedFiles} skipped` : '';
    showToast(
      `Imported ${summary.totalAssetsImported} assets (${detailParts.join(' · ')}) across ${summary.succeededFiles}/${summary.totalFiles} JSON files${failNote}.`,
    );
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      void runBulkImport(files);
    }
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      void runBulkImport(e.dataTransfer.files);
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
    const snippet =
      item.category === 'backgrounds'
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
      showToast(`Copied ${item.category} ref "${item.id}".`);
    } catch {
      showToast(`Asset ref key: ${item.id}`);
    }
  };

  const counts = useMemo(() => {
    let characters = 0;
    let props = 0;
    let backgrounds = 0;
    for (const it of items) {
      if (it.category === 'characters') characters += 1;
      else if (it.category === 'props') props += 1;
      else if (it.category === 'backgrounds') backgrounds += 1;
    }
    return {
      all: items.length,
      characters,
      props,
      backgrounds,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      if (activeTab !== 'all' && it.category !== activeTab) return false;
      if (!q) return true;
      return (
        it.id.toLowerCase().includes(q) ||
        it.label.toLowerCase().includes(q) ||
        it.sourceFile.toLowerCase().includes(q)
      );
    });
  }, [items, activeTab, searchQuery]);

  return (
    <>
      <div
        className={`space-y-3 rounded-xl border p-3.5 transition-colors ${
          vaultEnabled
            ? 'border-emerald-500/45 bg-emerald-950/15'
            : 'border-zinc-800 bg-zinc-950/85'
        } ${className}`}
      >
        {/* Header + Clear ON | OFF Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Database
                className={`h-4 w-4 shrink-0 ${
                  vaultEnabled ? 'text-emerald-400' : 'text-zinc-400'
                }`}
              />
              <h3 className="text-xs font-semibold text-zinc-100">
                Custom Asset Vault (IndexedDB)
              </h3>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400 tabular-nums">
              <span className={vaultEnabled ? 'font-medium text-emerald-300' : 'text-zinc-300'}>
                {vaultEnabled ? 'Vault: ON' : 'Single JSON Only: OFF'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{counts.characters} characters</span>
              <span aria-hidden="true">·</span>
              <span>{counts.props} props</span>
              <span aria-hidden="true">·</span>
              <span>{counts.backgrounds} backgrounds</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Prominent ON | OFF Toggle Switch */}
            <div
              role="group"
              aria-label="Custom Asset Vault mode toggle"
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
                Vault: ON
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
            ? 'Missing assetRef, characterId, and backgroundAssetRef keys resolve automatically from IndexedDB while your active JSON assetLibrary overrides matching keys.'
            : 'Single JSON Only (default): renders strictly from the active loaded JSON without merging external IndexedDB assets.'}
        </p>

        {/* Unlimited Multi-File JSON Upload & Drag-and-Drop Dropzone */}
        <input
          ref={multiFileInputRef}
          type="file"
          multiple
          accept=".json,application/json"
          onChange={handleFileChange}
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
            <span>Bulk Upload .json Files (No File Limit)</span>
          </div>
          <span className="text-[11px] text-zinc-400">
            Select or drag &amp; drop dozens or hundreds of JSON files at once · extracts characters, props &amp; backgrounds in async batches of 20
          </span>
        </div>

        {/* Live Batch Import Progress */}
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

        {/* Import / Action Summary Toast */}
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

        {/* Management Toolbar: Category Filter Tabs + Search + Backup Actions */}
        <div className="space-y-2 border-t border-zinc-800/80 pt-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Category Filter Tabs */}
            <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 p-1">
              {(
                [
                  { id: 'all', label: 'All', count: counts.all },
                  { id: 'characters', label: 'Characters', count: counts.characters },
                  { id: 'props', label: 'Props', count: counts.props },
                  { id: 'backgrounds', label: 'Backgrounds', count: counts.backgrounds },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    activeTab === tab.id
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              ))}
            </div>

            {/* Backup & Clear Actions */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={items.length === 0}
                onClick={handleExportVault}
                className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-medium text-zinc-200 transition-colors hover:border-zinc-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Vault (.json)</span>
              </button>
              <button
                type="button"
                disabled={items.length === 0}
                onClick={() => void handleClearVault()}
                className={`inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap ${
                  confirmClearArmed
                    ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-rose-500/50 hover:text-rose-200'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{confirmClearArmed ? 'Confirm Clear' : 'Clear Vault'}</span>
              </button>
            </div>
          </div>

          {/* Search Bar */}
          {items.length > 0 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search saved characters, props, or backgrounds by ID or filename..."
                className="min-h-[34px] w-full rounded-lg border border-zinc-800 bg-zinc-900 pl-8 pr-3 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          )}

          {/* Asset Rows */}
          {items.length === 0 ? (
            <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/40 px-3 py-3 text-center text-[11px] text-zinc-400">
              Vault is empty. Bulk upload episode or asset JSON files above to reuse characters, props, and backgrounds across videos.
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/40 px-3 py-3 text-center text-[11px] text-zinc-400">
              No vault assets match &quot;{searchQuery}&quot; in this category.
            </div>
          ) : (
            <div className="max-h-56 divide-y divide-zinc-800/80 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-900/50">
              {filteredItems.slice(0, 120).map((item) => (
                <div
                  key={item.compositeKey}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-zinc-900/90"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium text-zinc-100">{item.label}</span>
                      <span className="shrink-0 font-mono text-[10.5px] text-emerald-300/90">
                        {item.id}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-zinc-400 tabular-nums">
                      <span>{CATEGORY_LABELS[item.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {item.shapeCount} {item.shapeCount === 1 ? 'layer/shape' : 'shapes'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[160px]">{item.sourceFile}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleCopyAssetRef(item)}
                      title={`Copy reference snippet for ${item.id}`}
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
              ))}
              {filteredItems.length > 120 && (
                <div className="px-3 py-1.5 text-center text-[10.5px] text-zinc-500 tabular-nums">
                  Showing first 120 of {filteredItems.length} matching assets — refine search to filter.
                </div>
              )}
            </div>
          )}
        </div>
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
