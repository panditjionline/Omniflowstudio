import { ReactNode, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Film,
  Maximize2,
  ShieldCheck,
  Sparkles,
  Users,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import type { BlueprintValidationReport } from '../../services/blueprintSchemaValidator';
import type { RenderAspectRatio } from '../../services/mp4DirectorService';
import {
  clearWebgl3dRuntimeErrors,
  getWebgl3dRuntimeErrors,
  subscribeWebgl3dRuntimeErrors,
  type Webgl3dRuntimeErrorEntry,
} from '../../services/addons/webgl3d/webgl3dRuntimeDiagnostics';

export interface BlueprintJsonHealthSummaryProps {
  schemaReport: BlueprintValidationReport;
  jsonOk: boolean;
  syntaxError?: string | null;
  lockedDurationSec: number;
  activeAspectRatio: RenderAspectRatio;
  extraRepairCount?: number;
  extraRepairs?: string[];
  extraWarnings?: string[];
  compact?: boolean;
  onApplyAutoFix?: () => void;
  onApplyStaleTemplateMismatchFix?: (mode: 'recommended' | 'mute_bgm') => void;
  onOptimizeFrameBudget?: () => void;
  onSyncAspectRatio?: (ratio: RenderAspectRatio) => void;
  mobileMemoryGuard?: { active: boolean; advisory: string };
  actionSlot?: ReactNode;
}

export interface GroupedBlueprintDiagnosticEntry {
  severity: 'error' | 'warning' | 'autofix' | 'preflight' | 'note';
  code?: string;
  path?: string;
  message: string;
}

export interface GroupedBlueprintShotDiagnostics {
  shots: Array<{
    shotIndex: number;
    shotNumber: number;
    items: GroupedBlueprintDiagnosticEntry[];
  }>;
  globalItems: GroupedBlueprintDiagnosticEntry[];
  totalCount: number;
}

function extractDiagnosticShotIndex(pathText?: string, messageText?: string): number | null {
  const pathMatch = (pathText || '').match(/(?:^|\.|\[|\b)shots\[(\d+)\]/i);
  if (pathMatch) {
    const idx = Number.parseInt(pathMatch[1], 10);
    if (Number.isFinite(idx) && idx >= 0) return idx;
  }
  const msgMatch = (messageText || '').match(/\bShot\s*#?\s*(\d+)\b/i);
  if (msgMatch) {
    const num = Number.parseInt(msgMatch[1], 10);
    if (Number.isFinite(num) && num >= 1) return num - 1;
  }
  return null;
}

/**
 * Pure per-shot diagnostic grouper called lazily only when the collapsible
 * "JSON Warnings / Diagnostics" inspector is expanded.
 */
export function groupBlueprintDiagnosticsByShot(
  schemaReport: BlueprintValidationReport,
  extraRepairs: string[] = [],
  extraWarnings: string[] = [],
): GroupedBlueprintShotDiagnostics {
  const byShot = new Map<number, GroupedBlueprintDiagnosticEntry[]>();
  const globalItems: GroupedBlueprintDiagnosticEntry[] = [];
  let totalCount = 0;

  const pushEntry = (
    entry: GroupedBlueprintDiagnosticEntry,
    pathText?: string,
  ) => {
    totalCount += 1;
    const shotIdx = extractDiagnosticShotIndex(pathText, entry.message);
    if (shotIdx !== null && shotIdx >= 0) {
      let list = byShot.get(shotIdx);
      if (!list) {
        list = [];
        byShot.set(shotIdx, list);
      }
      list.push(entry);
    } else {
      globalItems.push(entry);
    }
  };

  for (const e of schemaReport.errors) {
    pushEntry({ severity: 'error', code: e.code, path: e.path, message: e.message }, e.path);
  }
  for (const f of schemaReport.autoFixes) {
    pushEntry({ severity: 'autofix', path: f.path, message: f.message }, f.path);
  }
  for (const r of extraRepairs) {
    pushEntry({ severity: 'autofix', message: `Fixed: ${r}` });
  }
  for (const w of schemaReport.warnings) {
    if (w.code === 'STALE_TEMPLATE_PRESET_MISMATCH') continue;
    pushEntry({ severity: 'warning', code: w.code, path: w.path, message: w.message }, w.path);
  }
  for (const pf of schemaReport.preflight?.findings ?? []) {
    pushEntry(
      {
        severity: pf.severity === 'error' ? 'error' : pf.severity === 'warning' ? 'warning' : 'preflight',
        code: pf.code,
        path: pf.path,
        message: pf.message,
      },
      pf.path,
    );
  }
  for (const note of extraWarnings) {
    pushEntry({ severity: 'note', message: note });
  }

  const shots = Array.from(byShot.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([shotIndex, items]) => ({
      shotIndex,
      shotNumber: shotIndex + 1,
      items,
    }));

  return { shots, globalItems, totalCount };
}

export function BlueprintJsonHealthSummary({
  schemaReport,
  jsonOk,
  syntaxError,
  lockedDurationSec,
  activeAspectRatio,
  extraRepairCount = 0,
  extraRepairs = [],
  extraWarnings = [],
  compact = false,
  onApplyAutoFix,
  onApplyStaleTemplateMismatchFix,
  onOptimizeFrameBudget,
  onSyncAspectRatio,
  mobileMemoryGuard,
  actionSlot,
}: BlueprintJsonHealthSummaryProps) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [shotDiagnosticsOpen, setShotDiagnosticsOpen] = useState(false);
  const [runtime3dErrors, setRuntime3dErrors] = useState<ReadonlyArray<Webgl3dRuntimeErrorEntry>>(
    () => getWebgl3dRuntimeErrors(),
  );

  useEffect(() => {
    setRuntime3dErrors(getWebgl3dRuntimeErrors());
    return subscribeWebgl3dRuntimeErrors(() => {
      setRuntime3dErrors(getWebgl3dRuntimeErrors());
    });
  }, []);

  const webgl3dStats = schemaReport.webgl3dStats;
  const has3dBadge = Boolean(webgl3dStats && webgl3dStats.webgl3dShotCount > 0);
  const hasRuntime3dErrors = runtime3dErrors.length > 0;
  const hasErrors = !jsonOk || schemaReport.errors.length > 0 || hasRuntime3dErrors;
  const totalAutoFixCount = schemaReport.autoFixes.length + extraRepairCount;
  const nonStaleWarnings = schemaReport.warnings.filter(
    (w) => w.code !== 'STALE_TEMPLATE_PRESET_MISMATCH',
  );
  const hasFrameBudgetWarning = schemaReport.warnings.some(
    (w) => w.code === 'FRAME_SHAPE_BUDGET_HIGH' || w.code === 'SHADOW_BLUR_BUDGET_HIGH',
  );
  const totalWarningCount = schemaReport.warnings.length + extraWarnings.length;
  const detectedRatio = schemaReport.stats.detectedAspectRatio;
  const isKnownDetectedRatio =
    detectedRatio === '9:16' ||
    detectedRatio === '16:9' ||
    detectedRatio === '1:1' ||
    detectedRatio === '4:5';
  const displayRatio = isKnownDetectedRatio ? detectedRatio : activeAspectRatio;
  const hasAspectMismatch = isKnownDetectedRatio && detectedRatio !== activeAspectRatio;

  const displayDurationSec = Number(
    (lockedDurationSec > 0 ? lockedDurationSec : schemaReport.stats.totalDurationSec).toFixed(1),
  );
  const shotCount = schemaReport.stats.shotCount;
  const charCount = schemaReport.stats.characterCount;
  const propCount = schemaReport.stats.propCount;

  const toneClasses = hasErrors
    ? 'border-rose-500/40 bg-rose-500/10 text-rose-100'
    : totalAutoFixCount > 0 || totalWarningCount > 0
      ? 'border-amber-500/35 bg-amber-500/10 text-amber-100'
      : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100';

  const statusLabel = !jsonOk
    ? 'Syntax Issue (Auto-Fix Ready)'
    : schemaReport.errors.length > 0
      ? `${schemaReport.errors.length} Schema Error${schemaReport.errors.length > 1 ? 's' : ''}`
      : totalAutoFixCount > 0
        ? `Auto-Fix Ready (${totalAutoFixCount} item${totalAutoFixCount > 1 ? 's' : ''})`
        : totalWarningCount > 0
          ? `Ready with ${totalWarningCount} Warning${totalWarningCount > 1 ? 's' : ''}`
          : 'Healthy · Ready to Export';

  const preflight = schemaReport.preflight;
  const preflightFindings = preflight?.findings ?? [];
  const preflightScore = preflight?.qualityScore;

  const hasDiagnosticLines =
    schemaReport.errors.length > 0 ||
    schemaReport.autoFixes.length > 0 ||
    nonStaleWarnings.length > 0 ||
    preflightFindings.length > 0 ||
    extraRepairs.length > 0 ||
    extraWarnings.length > 0;

  const groupedShotDiagnostics = useMemo(() => {
    if (!shotDiagnosticsOpen) return null;
    return groupBlueprintDiagnosticsByShot(schemaReport, extraRepairs, extraWarnings);
  }, [shotDiagnosticsOpen, schemaReport, extraRepairs, extraWarnings]);

  const totalGroupedDiagnosticCount =
    schemaReport.errors.length +
    schemaReport.autoFixes.length +
    nonStaleWarnings.length +
    preflightFindings.length +
    extraRepairs.length +
    extraWarnings.length;

  return (
    <div
      data-testid="blueprint-json-health-summary"
      className={`rounded-xl border ${compact ? 'p-2.5' : 'p-3'} text-[11px] transition-colors ${toneClasses}`}
    >
      {/* Top Status & Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 font-semibold">
          {hasErrors ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
          ) : totalAutoFixCount > 0 ? (
            <Wand2 className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          )}
          <span className="text-[11px] font-bold tracking-tight text-white">
            JSON Health Summary
          </span>
          <span className="text-white/40">·</span>
          <span className="tabular-nums">{statusLabel}</span>
          {schemaReport.stats.estimatedJsonKB > 0 && (
            <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300 tabular-nums">
              {schemaReport.stats.estimatedJsonKB} KB
            </span>
          )}
          {typeof preflightScore === 'number' && (
            <span
              data-testid="blueprint-preflight-quality-score"
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                preflightScore >= 85
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : preflightScore >= 65
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'bg-sky-500/20 text-sky-200'
              }`}
              title="Non-blocking preflight quality score (0–100)"
            >
              Quality {preflightScore}/100
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {actionSlot}
          {!actionSlot && onApplyAutoFix && (hasErrors || totalAutoFixCount > 0) && (
            <button
              type="button"
              onClick={onApplyAutoFix}
              className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-sky-400/50 bg-sky-500/20 px-2.5 text-[10.5px] font-semibold text-sky-100 hover:bg-sky-500/30"
            >
              <Wand2 className="h-3 w-3" />
              <span>{jsonOk ? 'Auto-Fix Blueprint' : 'Restore Safe JSON'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Metrics Grid */}
      <div
        className={`mt-2 grid gap-1.5 ${
          compact ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-2 sm:grid-cols-5'
        }`}
      >
        <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/25 px-2 py-1.5">
          <Film className="h-3.5 w-3.5 shrink-0 text-sky-300" />
          <div className="min-w-0 leading-tight">
            <div className="text-[9.5px] uppercase tracking-wider text-zinc-400">Shots</div>
            <div className="font-mono text-[11.5px] font-bold text-white tabular-nums">
              {shotCount}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/25 px-2 py-1.5">
          <Clock className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
          <div className="min-w-0 leading-tight">
            <div className="text-[9.5px] uppercase tracking-wider text-zinc-400">Locked Dur</div>
            <div className="font-mono text-[11.5px] font-bold text-white tabular-nums">
              {displayDurationSec}s
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-1 rounded-lg border border-white/10 bg-black/25 px-2 py-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <Maximize2 className="h-3.5 w-3.5 shrink-0 text-violet-300" />
            <div className="min-w-0 leading-tight">
              <div className="text-[9.5px] uppercase tracking-wider text-zinc-400">Aspect</div>
              <div className="font-mono text-[11.5px] font-bold text-white tabular-nums">
                {displayRatio}
              </div>
            </div>
          </div>
          {hasAspectMismatch && onSyncAspectRatio && isKnownDetectedRatio && (
            <button
              type="button"
              onClick={() => onSyncAspectRatio(detectedRatio)}
              className="shrink-0 rounded border border-violet-400/50 bg-violet-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-violet-100 hover:bg-violet-500/35"
              title={`Sync Studio aspect ratio to ${detectedRatio}`}
            >
              Sync
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/25 px-2 py-1.5">
          <Users className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          <div className="min-w-0 leading-tight">
            <div className="text-[9.5px] uppercase tracking-wider text-zinc-400">Cast &amp; Props</div>
            <div className="truncate font-mono text-[11px] font-bold text-white tabular-nums">
              {charCount}c · {propCount}p
            </div>
          </div>
        </div>

        <div className="col-span-2 flex items-center justify-between gap-1 rounded-lg border border-white/10 bg-black/25 px-2 py-1.5 sm:col-span-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <ShieldCheck
              className={`h-3.5 w-3.5 shrink-0 ${
                totalAutoFixCount > 0 ? 'text-amber-300' : 'text-emerald-300'
              }`}
            />
            <div className="min-w-0 leading-tight">
              <div className="text-[9.5px] uppercase tracking-wider text-zinc-400">Auto-Fixed</div>
              <div className="font-mono text-[11.5px] font-bold text-white tabular-nums">
                {totalAutoFixCount}
              </div>
            </div>
          </div>
          {totalAutoFixCount > 0 && onApplyAutoFix && (
            <button
              type="button"
              onClick={onApplyAutoFix}
              className="shrink-0 rounded border border-amber-400/50 bg-amber-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-100 hover:bg-amber-500/35"
              title="Apply all schema auto-fixes now"
            >
              Fix
            </button>
          )}
        </div>
      </div>

      {/* Syntax Error Line */}
      {syntaxError && (
        <p className="mt-2 rounded-lg border border-rose-500/35 bg-rose-950/50 px-2.5 py-1.5 font-mono text-[10.5px] text-rose-200">
          {syntaxError}
        </p>
      )}

      {/* Opt-In Live WebGL3D Pre-Render Health Badge */}
      {has3dBadge && webgl3dStats && (
        <div
          data-testid="webgl3d-health-badge"
          className={`mt-2 flex flex-wrap items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10.5px] ${
            webgl3dStats.hasCapOverflow || hasRuntime3dErrors
              ? 'border-rose-400/45 bg-rose-500/12 text-rose-100'
              : webgl3dStats.maxMeshes >= Math.ceil((webgl3dStats.meshCap || 64) * 0.85) ||
                  webgl3dStats.maxOutlines >= Math.ceil((webgl3dStats.outlineCap || 24) * 0.85) ||
                  webgl3dStats.maxCanvasMaps >= Math.ceil((webgl3dStats.canvasMapCap || 8) * 0.85)
                ? 'border-amber-400/40 bg-amber-500/10 text-amber-100'
                : 'border-cyan-400/35 bg-cyan-500/10 text-cyan-100'
          }`}
        >
          <span className="inline-flex items-center gap-1 font-semibold text-white">
            <Box className="h-3 w-3 text-cyan-300" />
            <span>3D ({webgl3dStats.webgl3dShotCount} shot{webgl3dStats.webgl3dShotCount > 1 ? 's' : ''})</span>
          </span>
          {(
            [
              ['Meshes', webgl3dStats.maxMeshes, webgl3dStats.meshCap],
              ['Outlines', webgl3dStats.maxOutlines, webgl3dStats.outlineCap],
              ['CanvasMap', webgl3dStats.maxCanvasMaps, webgl3dStats.canvasMapCap],
              ['Lights', webgl3dStats.maxLights, webgl3dStats.lightCap],
              ['Water', webgl3dStats.maxWaterShaders, webgl3dStats.waterShaderCap],
              ['Cloth', webgl3dStats.maxClothShaders, webgl3dStats.clothShaderCap],
            ] as const
          ).map(([label, val, cap]) => {
            const over = val > cap;
            const near = !over && val >= Math.ceil(cap * 0.85);
            return (
              <span
                key={label}
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                  over
                    ? 'bg-rose-500/25 text-rose-100'
                    : near
                      ? 'bg-amber-500/25 text-amber-100'
                      : 'bg-black/30 text-zinc-200'
                }`}
              >
                {label} {val}/{cap}
              </span>
            );
          })}
          {(webgl3dStats.maxGodRays ?? 0) > 0 && (
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                (webgl3dStats.maxGodRays ?? 0) > (webgl3dStats.godRayCap ?? 6)
                  ? 'bg-rose-500/25 text-rose-100'
                  : 'bg-black/30 text-amber-200'
              }`}
            >
              Rays {webgl3dStats.maxGodRays}/{webgl3dStats.godRayCap ?? 6}
            </span>
          )}
          {(webgl3dStats.maxEmissiveRims ?? 0) > 0 && (
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                (webgl3dStats.maxEmissiveRims ?? 0) > (webgl3dStats.emissiveRimCap ?? 16)
                  ? 'bg-rose-500/25 text-rose-100'
                  : 'bg-black/30 text-cyan-200'
              }`}
            >
              Rim {webgl3dStats.maxEmissiveRims}/{webgl3dStats.emissiveRimCap ?? 16}
            </span>
          )}
          {webgl3dStats.activeMood && (
            <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px] text-violet-200">
              mood: {webgl3dStats.activeMood}
            </span>
          )}
          {webgl3dStats.qualityMode && (
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                webgl3dStats.qualityMode === 'ultra'
                  ? 'bg-violet-500/25 text-violet-100'
                  : 'bg-black/30 text-emerald-200'
              }`}
            >
              LOD: {webgl3dStats.qualityMode}
            </span>
          )}
          {webgl3dStats.demotedFromUltra && (
            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-100">
              Ultra → Balanced (SW GL)
            </span>
          )}
          {webgl3dStats.bloomEnabled && (
            <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
              Bloom
            </span>
          )}
          {webgl3dStats.layerOrder === '2d_sky_3d_mid_2d_front' && (
            <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
              2D+3D
            </span>
          )}
          {(webgl3dStats.particleSystemCount ?? 0) > 0 && (
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                (webgl3dStats.particleSystemCount ?? 0) > (webgl3dStats.particleSystemCap ?? 4)
                  ? 'bg-rose-500/25 text-rose-100'
                  : 'bg-black/30 text-amber-200'
              }`}
            >
              Pts {webgl3dStats.particleSystemCount}/{webgl3dStats.particleSystemCap ?? 4}
            </span>
          )}
          {(webgl3dStats.trailRibbonCount ?? 0) > 0 && (
            <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px] text-sky-200 tabular-nums">
              Trail {webgl3dStats.trailRibbonCount}/4
            </span>
          )}
          {webgl3dStats.hasFootLock && (
            <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200">
              FootLock
            </span>
          )}
          {webgl3dStats.hasExpressionTrack && (
            <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px] text-fuchsia-200">
              Expr
            </span>
          )}
          {(webgl3dStats.instancedMeshCount ?? 0) > 0 && (
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                (webgl3dStats.instancedMeshCount ?? 0) > (webgl3dStats.instancedMeshCap ?? 12)
                  ? 'bg-rose-500/25 text-rose-100'
                  : 'bg-black/30 text-amber-200'
              }`}
            >
              Inst {webgl3dStats.instancedMeshCount}/{webgl3dStats.instancedMeshCap ?? 12}
            </span>
          )}
          {(webgl3dStats.mergedGroupCount ?? 0) > 0 && (
            <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200 tabular-nums">
              Merged {webgl3dStats.mergedGroupCount}
            </span>
          )}
          {(webgl3dStats.atlasCount ?? 0) > 0 && (
            <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200 tabular-nums">
              Atlas {webgl3dStats.atlasCount}
            </span>
          )}
          {(webgl3dStats.wordTriggerCount ?? 0) > 0 && (
            <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px] text-violet-200 tabular-nums">
              Triggers {webgl3dStats.wordTriggerCount}
            </span>
          )}
          {webgl3dStats.assetRefCount > 0 && (
            <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px] text-sky-200 tabular-nums">
              assetRef {webgl3dStats.assetRefCount}
            </span>
          )}
        </div>
      )}

      {/* Live WebGL3D Runtime Error Isolation Banner */}
      {hasRuntime3dErrors && (
        <div
          data-testid="webgl3d-runtime-error-banner"
          className="mt-2 rounded-lg border border-rose-500/45 bg-rose-950/55 px-2.5 py-2 text-[10.5px] text-rose-100"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-rose-200">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
              <span>
                WebGL3D Isolated Error{runtime3dErrors.length > 1 ? `s (${runtime3dErrors.length})` : ''}
              </span>
            </span>
            <button
              type="button"
              onClick={() => clearWebgl3dRuntimeErrors()}
              className="inline-flex items-center gap-0.5 rounded border border-rose-400/40 bg-rose-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-rose-100 hover:bg-rose-500/35"
              title="Clear runtime WebGL3D errors"
            >
              <X className="h-2.5 w-2.5" />
              <span>Clear</span>
            </button>
          </div>
          <ul className="mt-1 space-y-0.5 font-mono text-[10px] text-rose-100/90">
            {runtime3dErrors.slice(-4).map((err) => (
              <li key={err.id} className="truncate">
                • [{err.scope}
                {err.shotId ? ` · ${err.shotId}` : ''}
                {err.itemId ? ` #${err.itemId}` : ''}] {err.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* One-Click Fix Banner: Stale Template / BGM Mismatch */}
      {schemaReport.staleTemplateMismatch && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/45 bg-amber-500/15 px-2.5 py-2 text-[11px] text-amber-100">
          <div className="flex min-w-0 flex-1 items-start gap-1.5">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="leading-snug">{schemaReport.staleTemplateMismatch.message}</span>
          </div>
          {onApplyStaleTemplateMismatchFix && (
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onApplyStaleTemplateMismatchFix('recommended')}
                className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-amber-300/60 bg-amber-400/25 px-2.5 text-[10.5px] font-bold text-amber-50 transition-colors hover:bg-amber-400/35"
              >
                <Wand2 className="h-3 w-3" />
                <span>
                  Switch to {schemaReport.staleTemplateMismatch.suggestedVisualPreset} &amp;{' '}
                  {schemaReport.staleTemplateMismatch.suggestedBgmMode}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onApplyStaleTemplateMismatchFix('mute_bgm')}
                className="inline-flex min-h-[26px] items-center rounded-md border border-white/15 bg-black/30 px-2 text-[10.5px] font-medium text-amber-100 hover:bg-black/50"
              >
                Mute BGM
              </button>
            </div>
          )}
        </div>
      )}

      {/* One-Click Fix Banner: High Frame-Shape / ShadowBlur Budget */}
      {hasFrameBudgetWarning && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-400/40 bg-sky-500/12 px-2.5 py-2 text-[11px] text-sky-100">
          <div className="flex min-w-0 flex-1 items-start gap-1.5">
            <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300" />
            <span className="leading-snug">
              High frame render budget detected (peak {schemaReport.stats.maxShotActiveShapes}{' '}
              shapes / {schemaReport.stats.maxShotShadowBlurShapes} shadowBlurs per shot) — safe
              to render, or optimize for faster 30fps export.
            </span>
          </div>
          {onOptimizeFrameBudget && (
            <button
              type="button"
              onClick={onOptimizeFrameBudget}
              className="inline-flex min-h-[26px] shrink-0 items-center gap-1 rounded-md border border-sky-300/60 bg-sky-400/25 px-2.5 text-[10.5px] font-bold text-sky-50 transition-colors hover:bg-sky-400/35"
            >
              <Sparkles className="h-3 w-3" />
              <span>Optimize Render Budget</span>
            </button>
          )}
        </div>
      )}

      {/* Mobile / Safari Low-Memory Pre-Export Safety Guard Banner */}
      {mobileMemoryGuard?.active && (
        <div
          data-testid="mobile-memory-guard-banner"
          className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/12 px-2.5 py-1.5 text-[11px] text-amber-100"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span className="leading-snug">{mobileMemoryGuard.advisory}</span>
        </div>
      )}

      {/* Non-blocking Diagnostics List (compact toggle in compact mode; concise inline list in Pro mode) */}
      {hasDiagnosticLines && (
        <div className="mt-2">
          {compact ? (
            <>
              <button
                type="button"
                onClick={() => setDetailsOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-zinc-200 hover:text-white"
              >
                {detailsOpen ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
                <span>
                  {detailsOpen ? 'Hide' : 'View'} diagnostics (
                  {schemaReport.errors.length} err · {totalAutoFixCount} fix ·{' '}
                  {nonStaleWarnings.length + extraWarnings.length} warn)
                </span>
              </button>
              {detailsOpen && (
                <ul className="mt-1.5 space-y-0.5 text-[10.5px] opacity-95">
                  {schemaReport.errors.slice(0, 4).map((e, i) => (
                    <li key={`serr_${i}`} className="text-rose-200">
                      • Error ({e.path}): {e.message}
                    </li>
                  ))}
                  {schemaReport.autoFixes.slice(0, 4).map((f, i) => (
                    <li key={`sfix_${i}`} className="text-amber-200">
                      • Auto-Fixable: {f.message}
                    </li>
                  ))}
                  {extraRepairs.slice(0, 3).map((r, i) => (
                    <li key={`rep_${i}`}>• Fixed: {r}</li>
                  ))}
                  {nonStaleWarnings.slice(0, 6).map((w, i) => (
                    <li key={`swarn_${i}`} className="text-sky-200">
                      • Warning ({w.path}): {w.message}
                    </li>
                  ))}
                  {preflightFindings.slice(0, 6).map((pf, i) => (
                    <li
                      key={`pf_${i}`}
                      className={
                        pf.severity === 'error'
                          ? 'text-rose-200'
                          : pf.severity === 'warning'
                            ? 'text-amber-200'
                            : 'text-violet-200'
                      }
                    >
                      • Preflight [{pf.severity}] ({pf.path}): {pf.message}
                    </li>
                  ))}
                  {extraWarnings.slice(0, 4).map((w, i) => (
                    <li key={`warn_${i}`}>• Note: {w}</li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <ul className="space-y-0.5 text-[10.5px] opacity-95">
              {schemaReport.errors.slice(0, 4).map((e, i) => (
                <li key={`serr_${i}`} className="text-rose-200">
                  • Error ({e.path}): {e.message}
                </li>
              ))}
              {schemaReport.autoFixes.slice(0, 4).map((f, i) => (
                <li key={`sfix_${i}`} className="text-amber-200">
                  • Auto-Fixable: {f.message}
                </li>
              ))}
              {extraRepairs.slice(0, 4).map((r, i) => (
                <li key={`rep_${i}`}>• Fixed: {r}</li>
              ))}
              {nonStaleWarnings.slice(0, 6).map((w, i) => (
                <li key={`swarn_${i}`} className="text-sky-200">
                  • Warning ({w.path}): {w.message}
                </li>
              ))}
              {preflightFindings.slice(0, 6).map((pf, i) => (
                <li
                  key={`pf_inline_${i}`}
                  className={
                    pf.severity === 'error'
                      ? 'text-rose-200'
                      : pf.severity === 'warning'
                        ? 'text-amber-200'
                        : 'text-violet-200'
                  }
                >
                  • Preflight [{pf.severity}] ({pf.path}): {pf.message}
                </li>
              ))}
              {extraWarnings.slice(0, 4).map((w, i) => (
                <li key={`warn_${i}`}>• Note: {w}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Batch 9.2: Collapsed-by-default Per-Shot "JSON Warnings / Diagnostics" Inspector (lazy computed on expand) */}
      {hasDiagnosticLines && (
        <div className="mt-2 border-t border-white/10 pt-2">
          <button
            type="button"
            data-testid="json-diagnostics-collapsible-toggle"
            aria-expanded={shotDiagnosticsOpen}
            onClick={() => setShotDiagnosticsOpen((prev) => !prev)}
            className="inline-flex w-full items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-left text-[10.5px] font-semibold text-zinc-200 transition-colors hover:bg-black/40 hover:text-white"
          >
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="h-3 w-3 shrink-0 text-amber-300" />
              <span>JSON Warnings / Diagnostics ({totalGroupedDiagnosticCount})</span>
            </span>
            {shotDiagnosticsOpen ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            )}
          </button>

          {shotDiagnosticsOpen && groupedShotDiagnostics && (
            <div
              data-testid="json-diagnostics-collapsible-body"
              className="mt-1.5 space-y-1.5 rounded-lg border border-white/10 bg-black/30 p-2 text-[10.5px]"
            >
              {groupedShotDiagnostics.globalItems.length > 0 && (
                <details open className="rounded border border-white/10 bg-black/25 px-2 py-1">
                  <summary className="cursor-pointer font-semibold text-zinc-200">
                    Global / Root ({groupedShotDiagnostics.globalItems.length})
                  </summary>
                  <ul className="mt-1 space-y-0.5 pl-2">
                    {groupedShotDiagnostics.globalItems.map((item, idx) => (
                      <li
                        key={`gdiag_${idx}`}
                        className={
                          item.severity === 'error'
                            ? 'text-rose-200'
                            : item.severity === 'autofix'
                              ? 'text-amber-200'
                              : item.severity === 'preflight'
                                ? 'text-violet-200'
                                : 'text-sky-200'
                        }
                      >
                        • {item.code ? `[${item.code}] ` : ''}
                        {item.path ? `(${item.path}) ` : ''}
                        {item.message}
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {groupedShotDiagnostics.shots.map((shotGroup) => (
                <details
                  key={`sdiag_${shotGroup.shotIndex}`}
                  className="rounded border border-white/10 bg-black/25 px-2 py-1"
                >
                  <summary className="cursor-pointer font-semibold text-zinc-200">
                    Shot #{shotGroup.shotNumber} ({shotGroup.items.length})
                  </summary>
                  <ul className="mt-1 space-y-0.5 pl-2">
                    {shotGroup.items.map((item, idx) => (
                      <li
                        key={`sdiag_${shotGroup.shotIndex}_${idx}`}
                        className={
                          item.severity === 'error'
                            ? 'text-rose-200'
                            : item.severity === 'autofix'
                              ? 'text-amber-200'
                              : item.severity === 'preflight'
                                ? 'text-violet-200'
                                : 'text-sky-200'
                        }
                      >
                        • {item.code ? `[${item.code}] ` : ''}
                        {item.path ? `(${item.path}) ` : ''}
                        {item.message}
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
