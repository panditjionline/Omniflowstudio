import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  Layers,
  Lock,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { CreatorBrandProfile } from '../../data/creatorPresets';
import {
  createSampleMasterBlueprintFile,
  OmniFlowSmartPresetFile,
  parseAndValidatePresetJson,
  stripBlueprintToStyleOnlyPreset,
  triggerJsonFileDownload,
} from '../../services/cinemaStyleStore';
import type { ProBlueprintCompilerConfig } from '../../services/localScriptBlueprintCompiler';
import type { RenderAspectRatio } from '../../services/mp4DirectorService';
import {
  buildAiMasterContextPayload,
  type AiBuilderPromptMode,
} from '../../services/parametricSynthesisEngine';
import {
  getSelectedVaultItemsForPrompt,
  isCustomAssetVaultEnabled,
  setCustomAssetVaultEnabled,
  subscribeCustomAssetVault,
} from '../../services/customAssetVaultService';
import { trackEvent } from '../../services/analytics';
import {
  UniversalFileImporterBar,
  UniversalFileImporterBarProps,
} from './UniversalFileImporterBar';

export interface ActiveStyleOnlyBadgeInfo {
  presetName: string;
  characterCount: number;
  depthPresetLabel: string;
  safeZoneLocked: boolean;
  bgmEnabled: boolean;
}

interface StudioPresetBarProps {
  onApplyPresetFile: (
    preset: OmniFlowSmartPresetFile,
    options?: { mode?: 'full' | 'style_only' },
  ) => void;
  onBuildSavePreset: (options?: { includeShots?: boolean }) => OmniFlowSmartPresetFile;
  activeStyleOnlyBadge?: ActiveStyleOnlyBadgeInfo | null;
  onClearStyleOnlyBadge?: () => void;
  onImportVisualAsset?: UniversalFileImporterBarProps['onImportVisualAsset'];
  brand?: CreatorBrandProfile;
  aspectRatio?: RenderAspectRatio;
  compilerConfig?: Partial<ProBlueprintCompilerConfig>;
}

export function StudioPresetBar({
  onApplyPresetFile,
  onBuildSavePreset,
  activeStyleOnlyBadge = null,
  onClearStyleOnlyBadge,
  onImportVisualAsset,
  brand,
  aspectRatio,
  compilerConfig,
}: StudioPresetBarProps) {
  const fullFileInputRef = useRef<HTMLInputElement | null>(null);
  const styleOnlyFileInputRef = useRef<HTMLInputElement | null>(null);
  const [promptMode, setPromptMode] = useState<AiBuilderPromptMode>('full');
  const [vaultEnabled, setVaultEnabled] = useState<boolean>(() => isCustomAssetVaultEnabled());
  const [selectedVaultCount, setSelectedVaultCount] = useState<number>(() =>
    isCustomAssetVaultEnabled() ? getSelectedVaultItemsForPrompt().length : 0,
  );
  const [toast, setToast] = useState<{
    kind: 'success' | 'error';
    message: string;
    warnings?: string[];
  } | null>(null);

  useEffect(() => {
    const sync = () => {
      const en = isCustomAssetVaultEnabled();
      setVaultEnabled(en);
      setSelectedVaultCount(en ? getSelectedVaultItemsForPrompt().length : 0);
    };
    return subscribeCustomAssetVault(sync);
  }, []);

  const contextPayload = useMemo(() => {
    const useVault = vaultEnabled;
    const selectedItems = useVault ? getSelectedVaultItemsForPrompt() : undefined;
    return buildAiMasterContextPayload({
      mode: promptMode,
      useVaultAssets: useVault,
      selectedVaultItems: selectedItems,
    });
  }, [promptMode, vaultEnabled, selectedVaultCount]);

  const handleFullBlueprintFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const validated = parseAndValidatePresetJson(text);
      if (!validated.ok) {
        setToast({ kind: 'error', message: validated.error });
        return;
      }
      const isAlreadyStyleOnly =
        (!validated.preset.shots || validated.preset.shots.length === 0) &&
        (!validated.preset.content?.shots || validated.preset.content.shots.length === 0);
      onApplyPresetFile(validated.preset, {
        mode: isAlreadyStyleOnly ? 'style_only' : 'full',
      });
      trackEvent('blueprint_uploaded', {
        mode: isAlreadyStyleOnly ? 'style_only' : 'full',
        shots: validated.preset.shots?.length ?? validated.preset.content?.shots?.length ?? 0,
      });
      setToast({
        kind: 'success',
        message: validated.summaryToast,
        warnings: validated.warnings.length > 0 ? validated.warnings : undefined,
      });
    } catch {
      setToast({
        kind: 'error',
        message: 'Could not read that Blueprint/Style JSON file. Please choose a valid .json file.',
      });
    }
  };

  const handleStyleOnlyFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const validated = parseAndValidatePresetJson(text);
      if (!validated.ok) {
        setToast({ kind: 'error', message: validated.error });
        return;
      }
      const styleOnlyPreset = stripBlueprintToStyleOnlyPreset(validated.preset);
      onApplyPresetFile(styleOnlyPreset, { mode: 'style_only' });
      const charCount = styleOnlyPreset.assets?.characters?.length || 0;
      const depthLabel = styleOnlyPreset.assets?.defaultDepthPreset || 'cinema_25d';
      setToast({
        kind: 'success',
        message: `Applied Style-Only JSON "${styleOnlyPreset.presetName}" — old topic, script & shot dialogue stripped; locked palette, ${
          charCount > 0 ? `${charCount} character asset${charCount > 1 ? 's' : ''}, ` : ''
        }2.5D depth (${depthLabel}), safe-zone & audio (BGM: ${
          styleOnlyPreset.audio.bgmEnabled === false ? 'OFF' : 'ON'
        }) for your new script.`,
        warnings: validated.warnings.length > 0 ? validated.warnings : undefined,
      });
    } catch {
      setToast({
        kind: 'error',
        message: 'Could not read that Style-Only JSON file. Please choose a valid .json file.',
      });
    }
  };

  const handleDownloadMasterBlueprint = () => {
    const data = onBuildSavePreset({ includeShots: true });
    const slug = data.presetName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36);
    const shotCount = data.shots?.length || 0;
    const charCount = data.assets?.characters?.length || 0;
    triggerJsonFileDownload(`${slug || 'omniflow'}-master-blueprint-v5.json`, data);
    setToast({
      kind: 'success',
      message: `Saved v5 Master Blueprint JSON "${data.presetName}" (${shotCount} shot${
        shotCount !== 1 ? 's' : ''
      }, ${charCount} character asset${charCount !== 1 ? 's' : ''}, shot timings, 2.5D depthPreset, prop carryState & audio.bgmEnabled: ${
        data.audio.bgmEnabled === false ? 'false' : 'true'
      }).`,
    });
  };

  const handleDownloadStyleOnlyPreset = () => {
    const data = onBuildSavePreset({ includeShots: false });
    const slug = data.presetName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36);
    triggerJsonFileDownload(`${slug || 'omniflow'}-style-only-v5.json`, data);
    setToast({
      kind: 'success',
      message: `Saved Style-Only Preset JSON "${data.presetName}" (no old shots, topic, or dialogue included).`,
    });
  };

  const handleDownloadSampleBlueprint = () => {
    const sample = createSampleMasterBlueprintFile();
    triggerJsonFileDownload('omniflow-master-video-blueprint-v5-sample.json', sample);
    trackEvent('sample_blueprint_downloaded', { version: 'v5' });
    setToast({
      kind: 'success',
      message:
        'Downloaded Sample Master Blueprint JSON (v5 contract) — edit and upload right back!',
    });
  };

  const handleCopyAiDirectorPrompt = async () => {
    const promptText = contextPayload.promptText;
    let copied = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(promptText);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = promptText;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.pointerEvents = 'none';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }

    const modeLabelMap: Record<AiBuilderPromptMode, string> = {
      full: 'Full',
      '2d': '2D',
      '25d': '2.5D',
      '3d': '3D',
      hybrid: 'Hybrid',
    };

    const kb = (contextPayload.byteLength / 1024).toFixed(1);
    const vaultTag = contextPayload.vaultIncluded
      ? ` + ${contextPayload.assetCount} Vault asset(s)`
      : ' (Pure JSON, Vault OFF)';

    setToast({
      kind: copied ? 'success' : 'error',
      message: copied
        ? `Copied Master Prompt (${modeLabelMap[promptMode]}, ${kb} KB${vaultTag}) to clipboard!`
        : 'Clipboard access was blocked by the browser. Use Download AI Context (.json) instead.',
    });
  };

  const handleDownloadAiContextJson = () => {
    const blob = new Blob([contextPayload.jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'omniflow-ai-master-context.json';
    a.click();
    URL.revokeObjectURL(url);
    const kb = (contextPayload.byteLength / 1024).toFixed(1);
    setToast({
      kind: 'success',
      message: `Downloaded omniflow-ai-master-context.json (${kb} KB${
        contextPayload.vaultIncluded
          ? `, ${contextPayload.assetCount} Vault asset(s)`
          : ', Pure JSON — Vault OFF'
      }). Upload it straight to ChatGPT, Gemini, or Claude!`,
    });
  };

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
        <input
          ref={fullFileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={(e) => void handleFullBlueprintFileChange(e)}
          className="hidden"
        />
        <input
          ref={styleOnlyFileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={(e) => void handleStyleOnlyFileChange(e)}
          className="hidden"
        />

        <button
          type="button"
          onClick={handleDownloadMasterBlueprint}
          title="Download complete v5 Master Blueprint JSON (assets, shot timings, 2.5D depthPreset, carryState & audio.bgmEnabled)"
          className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/14 px-2.5 text-[11px] font-semibold text-emerald-100 whitespace-nowrap transition-colors hover:border-emerald-400/75 hover:bg-emerald-500/22 sm:min-h-[40px] sm:w-auto sm:justify-start sm:px-3.5 sm:text-xs"
        >
          <Download className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
          <span className="truncate sm:hidden">Save JSON</span>
          <span className="hidden sm:inline">Download / Save My JSON</span>
        </button>

        <button
          type="button"
          onClick={handleDownloadStyleOnlyPreset}
          title="Download clean Style-Only JSON (colors, brand, lighting, captions & audio only — zero old shots or script)"
          className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-teal-500/45 bg-teal-500/12 px-2.5 text-[11px] font-semibold text-teal-100 whitespace-nowrap transition-colors hover:border-teal-400/75 hover:bg-teal-500/20 sm:min-h-[40px] sm:w-auto sm:justify-start sm:px-3.5 sm:text-xs"
        >
          <Download className="h-3.5 w-3.5 shrink-0 text-teal-300" />
          <span className="truncate sm:hidden">Save Style</span>
          <span className="hidden sm:inline">Save Style-Only</span>
        </button>

        <button
          type="button"
          onClick={() => fullFileInputRef.current?.click()}
          title="Upload a complete Master Blueprint JSON (restores style, audio, characters & exact shots)"
          className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-semibold text-zinc-100 whitespace-nowrap transition-colors hover:border-amber-400/60 hover:bg-zinc-800 sm:min-h-[40px] sm:w-auto sm:justify-start sm:px-3.5 sm:text-xs"
        >
          <Upload className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span className="truncate sm:hidden">Upload JSON</span>
          <span className="hidden sm:inline">Upload Blueprint JSON</span>
        </button>

        <div className="col-span-2 inline-flex min-h-[36px] w-full flex-wrap items-center overflow-hidden rounded-xl border border-violet-500/45 bg-violet-500/14 sm:col-span-1 sm:min-h-[40px] sm:w-auto sm:flex-nowrap">
          {contextPayload.shouldPreferDownload ? (
            <>
              <button
                type="button"
                onClick={handleDownloadAiContextJson}
                title={`Prompt is ${(contextPayload.byteLength / 1024).toFixed(1)} KB (> 12 KB) — download omniflow-ai-master-context.json for reliable mobile upload`}
                className="inline-flex h-full flex-1 shrink-0 items-center justify-center gap-1.5 bg-violet-500/35 px-2.5 text-[11px] font-bold text-white whitespace-nowrap transition-colors hover:bg-violet-500/50 sm:flex-none sm:justify-start sm:px-3 sm:text-xs"
              >
                <Download className="h-3.5 w-3.5 shrink-0 text-violet-100" />
                <span className="truncate sm:hidden">AI Context JSON</span>
                <span className="hidden sm:inline">Download AI Context (.json)</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyAiDirectorPrompt()}
                title="Copy Master Prompt text to clipboard"
                className="inline-flex h-full shrink-0 items-center justify-center gap-1 border-l border-violet-500/35 px-2 text-[11px] font-semibold text-violet-100 whitespace-nowrap transition-colors hover:bg-violet-500/24 sm:px-2.5 sm:text-xs"
              >
                <Copy className="h-3.5 w-3.5 shrink-0 text-violet-300" />
                <span className="hidden sm:inline">Copy</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void handleCopyAiDirectorPrompt()}
                title="Copy the v5 Master AI Director Prompt for ChatGPT, Gemini, or Claude"
                className="inline-flex h-full flex-1 shrink-0 items-center justify-center gap-1.5 px-2.5 text-[11px] font-semibold text-violet-100 whitespace-nowrap transition-colors hover:bg-violet-500/24 sm:flex-none sm:justify-start sm:px-3 sm:text-xs"
              >
                <Copy className="h-3.5 w-3.5 shrink-0 text-violet-300" />
                <span className="truncate sm:hidden">AI Prompt</span>
                <span className="hidden sm:inline">Copy Master Prompt</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadAiContextJson}
                title="Download omniflow-ai-master-context.json"
                className="inline-flex h-full shrink-0 items-center justify-center gap-1 border-l border-violet-500/35 px-2 text-[11px] font-medium text-violet-200 whitespace-nowrap transition-colors hover:bg-violet-500/24 sm:px-2.5 sm:text-xs"
              >
                <Download className="h-3.5 w-3.5 shrink-0 text-violet-300" />
                <span className="hidden sm:inline">.json</span>
              </button>
            </>
          )}
          <div
            role="group"
            aria-label="AI prompt engine mode"
            className="flex h-full shrink-0 items-center border-l border-violet-500/35 bg-zinc-950/55 px-0.5"
          >
            {(
              [
                ['full', 'Full'],
                ['2d', '2D'],
                ['25d', '2.5D'],
                ['3d', '3D'],
                ['hybrid', 'Hybrid'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setPromptMode(value)}
                aria-pressed={promptMode === value}
                className={`rounded-md px-1.5 py-1 text-[10px] font-semibold whitespace-nowrap transition-colors ${
                  promptMode === value
                    ? 'bg-violet-500/35 text-white'
                    : 'text-violet-200/75 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-pressed={vaultEnabled}
            onClick={() => setCustomAssetVaultEnabled(!vaultEnabled)}
            title="Use Vault Assets toggle (default OFF keeps prompts 100% Pure JSON)"
            className={`h-full shrink-0 border-l border-violet-500/35 px-2 text-[10px] font-bold whitespace-nowrap transition-colors ${
              vaultEnabled
                ? 'bg-emerald-500/25 text-emerald-200 hover:bg-emerald-500/35'
                : 'bg-zinc-950/55 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {vaultEnabled ? `Vault: ON${selectedVaultCount > 0 ? ` (${selectedVaultCount})` : ''}` : 'Vault: OFF'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => styleOnlyFileInputRef.current?.click()}
          title="Upload any saved JSON to apply ONLY its visual & audio DNA (characters, colors, typography/safe-zone, 2.5D depthPreset & BGM) onto your new script or uploaded audio"
          className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-sky-500/45 bg-sky-500/12 px-2.5 text-[11px] font-semibold text-sky-100 whitespace-nowrap transition-colors hover:border-sky-400/75 hover:bg-sky-500/20 sm:min-h-[40px] sm:w-auto sm:justify-start sm:px-3.5 sm:text-xs"
        >
          <Layers className="h-3.5 w-3.5 shrink-0 text-sky-300" />
          <span className="truncate sm:hidden">Style-Only</span>
          <span className="hidden sm:inline">Style-Only JSON</span>
        </button>

        <button
          type="button"
          onClick={handleDownloadSampleBlueprint}
          className="col-span-2 inline-flex min-h-[32px] items-center justify-center gap-1.5 px-2.5 text-[11px] font-medium text-zinc-400 whitespace-nowrap underline-offset-4 hover:text-zinc-200 hover:underline sm:col-span-1 sm:min-h-[40px] sm:justify-start sm:text-xs"
        >
          <FileJson className="h-3.5 w-3.5 shrink-0" />
          <span>Sample Master Blueprint</span>
        </button>
      </div>

      {/* Universal File Importer (.txt, .md, .csv, .srt, .vtt, .svg, .png, .webp) */}
      <div className="border-t border-zinc-800/80 pt-2.5">
        <UniversalFileImporterBar
          onImportBlueprintPreset={(preset) => {
            const hasShots =
              (preset.shots && preset.shots.length > 0) ||
              (preset.content?.shots && preset.content.shots.length > 0);
            onApplyPresetFile(preset, { mode: hasShots ? 'full' : 'style_only' });
          }}
          onImportVisualAsset={onImportVisualAsset}
          brand={brand}
          aspectRatio={aspectRatio}
          compilerConfig={compilerConfig}
        />
      </div>

      {/* Active Style-Only JSON Confirmation Badge */}
      {activeStyleOnlyBadge && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/50 bg-sky-500/12 px-3 py-2 text-xs text-sky-100">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-sky-400/20 px-2 py-0.5 text-[10.5px] font-bold text-sky-200">
              <Lock className="h-3 w-3" />
              <span>Style-Only JSON Active</span>
            </span>
            <span className="font-semibold text-white">
              &ldquo;{activeStyleOnlyBadge.presetName}&rdquo;
            </span>
            <span className="text-[11px] text-sky-200/90">
              Visual &amp; audio DNA locked for your new script
              {activeStyleOnlyBadge.characterCount > 0
                ? ` · ${activeStyleOnlyBadge.characterCount} character${
                    activeStyleOnlyBadge.characterCount > 1 ? 's' : ''
                  }`
                : ''}
              {` · ${activeStyleOnlyBadge.depthPresetLabel}`}
              {activeStyleOnlyBadge.safeZoneLocked ? ' · 1080×1920 Safe-Zone' : ''}
              {` · BGM: ${activeStyleOnlyBadge.bgmEnabled ? 'ON' : 'OFF'}`}
            </span>
          </div>
          {onClearStyleOnlyBadge && (
            <button
              type="button"
              onClick={onClearStyleOnlyBadge}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-400/35 bg-zinc-950/70 px-2 py-1 text-[10.5px] font-semibold text-sky-200 hover:bg-zinc-900"
            >
              <X className="h-3 w-3" />
              <span>Clear Style Lock</span>
            </button>
          )}
        </div>
      )}

      {toast && (
        <div
          className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
            toast.kind === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-100'
          }`}
        >
          <div className="flex items-start gap-2">
            {toast.kind === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            )}
            <div className="space-y-1">
              <span className="block leading-relaxed">{toast.message}</span>
              {toast.warnings && toast.warnings.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-amber-200/90">
                  {toast.warnings.slice(0, 4).map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="shrink-0 text-zinc-400 hover:text-white"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
