import { ReactNode, useState } from 'react';
import {
  AlertTriangle,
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
  Zap,
} from 'lucide-react';
import type { BlueprintValidationReport } from '../../services/blueprintSchemaValidator';
import type { RenderAspectRatio } from '../../services/mp4DirectorService';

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

  const hasErrors = !jsonOk || schemaReport.errors.length > 0;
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
    </div>
  );
}
