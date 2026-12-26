import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Layers,
  SlidersHorizontal,
  Subtitles,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, DragEvent, useRef, useState } from 'react';
import type { CreatorBrandProfile } from '../../data/creatorPresets';
import {
  OmniFlowSmartPresetFile,
  parseAndValidatePresetJson,
} from '../../services/cinemaStyleStore';
import type { ProBlueprintCompilerConfig } from '../../services/localScriptBlueprintCompiler';
import type { RenderAspectRatio } from '../../services/mp4DirectorService';
import {
  importUniversalFile,
  tryImportImageStoryboardV1Json,
  UniversalVisualAssetImportSuccess,
  VisualAssetImportPlacement,
  VisualAssetPlacementRole,
} from '../../services/universalFileImporter';

export interface UniversalFileImporterBarProps {
  onImportBlueprintPreset: (
    preset: OmniFlowSmartPresetFile,
    summary: string,
    warnings: string[],
  ) => void;
  onImportVisualAsset?: (
    asset: UniversalVisualAssetImportSuccess,
    placement: VisualAssetImportPlacement,
  ) => Promise<{ ok: boolean; message: string; warnings?: string[] }> | {
    ok: boolean;
    message: string;
    warnings?: string[];
  };
  brand?: CreatorBrandProfile;
  aspectRatio?: RenderAspectRatio;
  compilerConfig?: Partial<ProBlueprintCompilerConfig>;
}

const FORMAT_CHIPS = [
  { label: '.txt / .md', icon: FileText, hint: 'Plain script to timed shots' },
  { label: '.csv', icon: FileSpreadsheet, hint: 'Spreadsheet batch shots' },
  { label: '.srt / .vtt', icon: Subtitles, hint: 'Synced subtitle captions' },
  { label: '.svg', icon: FileCode2, hint: 'Sanitized vector prop / layer' },
  { label: '.png / .webp', icon: ImageIcon, hint: 'Cutout overlay / background' },
] as const;

export function UniversalFileImporterBar({
  onImportBlueprintPreset,
  onImportVisualAsset,
  brand,
  aspectRatio,
  compilerConfig,
}: UniversalFileImporterBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [showVisualOptions, setShowVisualOptions] = useState(false);
  const [visualRole, setVisualRole] = useState<'auto' | VisualAssetPlacementRole>('auto');
  const [targetShot, setTargetShot] = useState<'current' | 'all'>('current');
  const [posX, setPosX] = useState<number>(50);
  const [posY, setPosY] = useState<number>(48);
  const [boxWidthPct, setBoxWidthPct] = useState<number>(44);
  const [opacityPct, setOpacityPct] = useState<number>(100);
  const [saveToVault, setSaveToVault] = useState<boolean>(true);
  const [lastVisualAsset, setLastVisualAsset] =
    useState<UniversalVisualAssetImportSuccess | null>(null);

  const [notice, setNotice] = useState<{
    kind: 'success' | 'error';
    message: string;
    warnings?: string[];
  } | null>(null);

  const buildPlacement = (
    detectedFormat?: 'svg' | 'png' | 'webp',
    overrides?: Partial<VisualAssetImportPlacement>,
  ): VisualAssetImportPlacement => {
    const resolvedRole: VisualAssetPlacementRole =
      overrides?.role ||
      (visualRole === 'auto'
        ? detectedFormat === 'svg'
          ? 'prop'
          : 'overlay'
        : visualRole);
    return {
      role: resolvedRole,
      x: overrides?.x ?? posX / 100,
      y: overrides?.y ?? posY / 100,
      w: overrides?.w ?? (resolvedRole === 'background' ? 1 : boxWidthPct / 100),
      opacity: overrides?.opacity ?? opacityPct / 100,
      targetShot: overrides?.targetShot ?? targetShot,
      saveToVault: overrides?.saveToVault ?? saveToVault,
    };
  };

  const applyVisualWithPlacement = async (
    asset: UniversalVisualAssetImportSuccess,
    placement: VisualAssetImportPlacement,
  ) => {
    if (!onImportVisualAsset) {
      setNotice({
        kind: 'error',
        message: 'Visual asset import is not connected in this view.',
      });
      return;
    }
    const res = await onImportVisualAsset(asset, placement);
    if (!res.ok) {
      setNotice({
        kind: 'error',
        message: res.message,
        warnings: res.warnings,
      });
      return;
    }
    setLastVisualAsset(asset);
    setNotice({
      kind: 'success',
      message: res.message,
      warnings: res.warnings && res.warnings.length > 0 ? res.warnings : undefined,
    });
  };

  const processFile = async (file: File) => {
    setIsBusy(true);
    setNotice(null);

    try {
      // Gracefully accept .json if dropped directly onto the universal dropzone
      if (
        file.name.trim().toLowerCase().endsWith('.json') ||
        file.type === 'application/json'
      ) {
        const text = await file.text();
        const v1Result = tryImportImageStoryboardV1Json(text, file.name, brand);
        if (v1Result.matched) {
          if (!v1Result.ok || !v1Result.preset) {
            setNotice({
              kind: 'error',
              message: v1Result.error || 'Invalid omniflow-image-storyboard-v1 JSON.',
            });
            return;
          }
          onImportBlueprintPreset(
            v1Result.preset,
            v1Result.summaryToast || 'Imported Image Storyboard v1.',
            v1Result.warnings || [],
          );
          setLastVisualAsset(null);
          setNotice({
            kind: 'success',
            message: v1Result.summaryToast || 'Imported Image Storyboard v1.',
            warnings: v1Result.warnings && v1Result.warnings.length > 0 ? v1Result.warnings : undefined,
          });
          return;
        }
        const validated = parseAndValidatePresetJson(text);
        if (!validated.ok) {
          setNotice({ kind: 'error', message: validated.error });
          return;
        }
        onImportBlueprintPreset(
          validated.preset,
          validated.summaryToast,
          validated.warnings,
        );
        setLastVisualAsset(null);
        setNotice({
          kind: 'success',
          message: validated.summaryToast,
          warnings: validated.warnings.length > 0 ? validated.warnings : undefined,
        });
        return;
      }

      const prePlacement: VisualAssetImportPlacement | undefined =
        visualRole !== 'auto'
          ? {
              role: visualRole,
              x: posX / 100,
              y: posY / 100,
              w: visualRole === 'background' ? 1 : boxWidthPct / 100,
              opacity: opacityPct / 100,
              targetShot,
              saveToVault,
            }
          : {
              x: posX / 100,
              y: posY / 100,
              w: boxWidthPct / 100,
              opacity: opacityPct / 100,
              targetShot,
              saveToVault,
            };

      const imported = await importUniversalFile(file, {
        brand,
        aspectRatio,
        compilerConfig,
        visualPlacement: prePlacement,
      });

      if (!imported.ok) {
        setNotice({ kind: 'error', message: imported.error });
        return;
      }

      if (imported.kind === 'blueprint') {
        setLastVisualAsset(null);
        onImportBlueprintPreset(imported.preset, imported.summary, imported.warnings);
        setNotice({
          kind: 'success',
          message: imported.summary,
          warnings: imported.warnings.length > 0 ? imported.warnings : undefined,
        });
        return;
      }

      const effectivePlacement = buildPlacement(imported.format);
      await applyVisualWithPlacement(imported, effectivePlacement);
    } catch (err) {
      setNotice({
        kind: 'error',
        message:
          err instanceof Error
            ? `Import failed: ${err.message}`
            : 'Could not import that file.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void processFile(file);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  return (
    <div className="space-y-2">
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.text,.md,.markdown,.csv,.srt,.vtt,.svg,.png,.webp,.json"
        onChange={handleFileChange}
        className="hidden"
      />

      <div
        role="button"
        tabIndex={0}
        onClick={() => !isBusy && fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (!isBusy && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`flex flex-row items-center justify-between gap-2 rounded-xl border border-dashed px-3 py-2 transition-colors sm:px-3.5 sm:py-2.5 ${
          isDragging
            ? 'border-emerald-400 bg-emerald-500/15'
            : 'border-zinc-700/90 bg-zinc-950/65 hover:border-emerald-500/55 hover:bg-zinc-900/80'
        } ${isBusy ? 'cursor-wait opacity-75' : 'cursor-pointer'}`}
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-xs font-semibold text-zinc-100">
              <span className="sm:hidden">Import File</span>
              <span className="hidden sm:inline">Universal File Importer</span>
            </span>
            <span className="hidden text-[11px] text-zinc-400 sm:inline">
              Converts scripts, spreadsheets, subtitles, SVGs &amp; cutouts into JSON blueprint shots or layers
            </span>
          </div>
          <p className="whitespace-nowrap font-mono text-[9.5px] tracking-tight text-zinc-400 sm:hidden">
            .txt·.csv·.srt·.svg·.png
          </p>
          <div className="hidden flex-wrap items-center gap-1.5 sm:flex">
            {FORMAT_CHIPS.map((chip) => {
              const Icon = chip.icon;
              return (
                <span
                  key={chip.label}
                  title={chip.hint}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900/90 px-2 py-0.5 font-mono text-[10.5px] text-zinc-300"
                >
                  <Icon className="h-3 w-3 text-emerald-400/90" />
                  <span>{chip.label}</span>
                </span>
              );
            })}
          </div>
        </div>

        <div
          className="flex shrink-0 items-center gap-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setShowVisualOptions((v) => !v)}
            title="Configure how .svg, .png, and .webp assets are placed & stored"
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2 text-[11px] font-medium transition-colors whitespace-nowrap sm:min-h-[36px] sm:px-2.5 ${
              showVisualOptions
                ? 'border-sky-400/60 bg-sky-500/15 text-sky-100'
                : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500 hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Layer Options</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/18 px-3 text-[11px] font-semibold text-emerald-100 transition-colors hover:border-emerald-400 hover:bg-emerald-500/28 disabled:opacity-50 whitespace-nowrap sm:min-h-[36px] sm:px-3.5 sm:text-xs"
          >
            <Upload className="h-3.5 w-3.5 text-emerald-300" />
            <span>{isBusy ? 'Importing...' : 'Import'}</span>
            <span className="hidden sm:inline">File</span>
          </button>
        </div>
      </div>

      {/* Collapsible Layer / Prop Placement Controls for SVG / PNG / WebP */}
      {showVisualOptions && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/85 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
            <div className="flex items-center gap-1.5 font-medium text-zinc-200">
              <Layers className="h-3.5 w-3.5 text-sky-300" />
              <span>Visual Layer &amp; Cutout Import Settings (.svg, .png, .webp)</span>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-300">
              <input
                type="checkbox"
                checked={saveToVault}
                onChange={(e) => setSaveToVault(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-zinc-600 bg-zinc-900 accent-emerald-500"
              />
              <Database className="h-3 w-3 text-emerald-400" />
              <span>Also save to Asset Vault</span>
            </label>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-6">
            <label className="space-y-1">
              <span className="block text-[10.5px] text-zinc-400">Asset Role</span>
              <select
                value={visualRole}
                onChange={(e) =>
                  setVisualRole(e.target.value as 'auto' | VisualAssetPlacementRole)
                }
                className="min-h-[32px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-[11px] text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="auto">Auto (SVG→Prop, PNG/WebP→Overlay)</option>
                <option value="overlay">Overlay Cutout (Foreground)</option>
                <option value="background">Background Layer (zDepth -10)</option>
                <option value="prop">Scalable Stage Prop</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[10.5px] text-zinc-400">Apply To</span>
              <select
                value={targetShot}
                onChange={(e) => setTargetShot(e.target.value as 'current' | 'all')}
                className="min-h-[32px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-[11px] text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="current">Current Shot</option>
                <option value="all">All Shots</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[10.5px] text-zinc-400 tabular-nums">
                X Position ({posX}%)
              </span>
              <input
                type="range"
                min={5}
                max={95}
                value={posX}
                onChange={(e) => setPosX(Number(e.target.value))}
                className="w-full accent-emerald-400"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[10.5px] text-zinc-400 tabular-nums">
                Y Position ({posY}%)
              </span>
              <input
                type="range"
                min={5}
                max={95}
                value={posY}
                onChange={(e) => setPosY(Number(e.target.value))}
                className="w-full accent-emerald-400"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[10.5px] text-zinc-400 tabular-nums">
                Size ({boxWidthPct}%)
              </span>
              <input
                type="range"
                min={10}
                max={100}
                value={boxWidthPct}
                onChange={(e) => setBoxWidthPct(Number(e.target.value))}
                className="w-full accent-emerald-400"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[10.5px] text-zinc-400 tabular-nums">
                Opacity ({opacityPct}%)
              </span>
              <input
                type="range"
                min={15}
                max={100}
                value={opacityPct}
                onChange={(e) => setOpacityPct(Number(e.target.value))}
                className="w-full accent-emerald-400"
              />
            </label>
          </div>

          {lastVisualAsset && onImportVisualAsset && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-2">
              <span className="text-[11px] text-zinc-400">
                Last visual asset: <strong className="text-zinc-200">{lastVisualAsset.label}</strong> ({lastVisualAsset.width}×{lastVisualAsset.height})
              </span>
              <button
                type="button"
                onClick={() =>
                  void applyVisualWithPlacement(
                    lastVisualAsset,
                    buildPlacement(lastVisualAsset.format),
                  )
                }
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-sky-400/50 bg-sky-500/15 px-2.5 text-[11px] font-semibold text-sky-100 hover:bg-sky-500/25"
              >
                Re-apply Placement to Shot JSON
              </button>
            </div>
          )}
        </div>
      )}

      {/* Import Result / Validation Notification */}
      {notice && (
        <div
          className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
            notice.kind === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
              : 'border-rose-500/45 bg-rose-500/12 text-rose-100'
          }`}
        >
          <div className="flex items-start gap-2">
            {notice.kind === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            )}
            <div className="space-y-1">
              <span className="block leading-relaxed">{notice.message}</span>
              {notice.warnings && notice.warnings.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-amber-200/90">
                  {notice.warnings.slice(0, 5).map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss import message"
            className="shrink-0 text-zinc-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
