import { Lock, RotateCcw, SlidersHorizontal, Sparkles, Unlock } from 'lucide-react';
import { useMemo, useState } from 'react';
import { isCloudflareConfigured } from '../services/imageService';
import { KEYLESS_POLLINATIONS_KEY } from '../services/llmClient';
import {
  formatModelDisplayName,
  getSelectableModelsForCategory,
  SelectableModelOption,
} from '../services/modelRouter';
import {
  ApiKeyEntry,
  CloudflareConfig,
  StickyLockCategory,
  StickyModelLock,
  VideoApiKeyEntry,
} from '../types/studio';

interface StickyModelLockBarProps {
  category: StickyLockCategory;
  lock: StickyModelLock | null;
  apiKeys: ApiKeyEntry[];
  cloudflareConfig?: CloudflareConfig | null;
  videoApiKeys?: VideoApiKeyEntry[];
  onLockModel: (option: SelectableModelOption) => void;
  onUnlockModel: () => void;
  compact?: boolean;
  labelPrefix?: string;
}

export function StickyModelLockBar({
  category,
  lock,
  apiKeys,
  cloudflareConfig,
  videoApiKeys = [],
  onLockModel,
  onUnlockModel,
  compact = false,
  labelPrefix,
}: StickyModelLockBarProps) {
  const [pickerOpen, setPickerOpen] = useState(false);

  const cloudflareReady = useMemo(
    () => isCloudflareConfigured(cloudflareConfig),
    [cloudflareConfig],
  );

  const options = useMemo(
    () =>
      getSelectableModelsForCategory(
        category,
        apiKeys,
        cloudflareConfig,
        cloudflareReady,
        videoApiKeys,
        category === 'text' ? KEYLESS_POLLINATIONS_KEY : undefined,
      ),
    [category, apiKeys, cloudflareConfig, cloudflareReady, videoApiKeys],
  );

  const topBest = options[0] || null;
  const lockedDisplayName = lock
    ? formatModelDisplayName(lock.provider, lock.model)
    : topBest
      ? topBest.displayName
      : category === 'text'
        ? 'Pollinations Free'
        : 'Pollinations FLUX';

  const activeValue = lock ? `${lock.keyId}::${lock.model}` : '';

  const handleSelectValue = (val: string) => {
    const found = options.find((o) => o.value === val);
    if (found) {
      onLockModel(found);
      setPickerOpen(false);
    }
  };

  return (
    <div
      className={`rounded-xl border transition-colors ${
        lock
          ? 'border-emerald-500/30 bg-emerald-950/20'
          : 'border-zinc-800 bg-zinc-900/60'
      } ${compact ? 'px-2.5 py-1.5' : 'px-3 py-2.5'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Status Indicator */}
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
              lock
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-zinc-700 bg-zinc-950 text-zinc-300'
            }`}
          >
            {lock ? (
              <Lock className="h-3 w-3 shrink-0" />
            ) : (
              <Sparkles className="h-3 w-3 shrink-0 text-emerald-400" />
            )}
            <span className="truncate max-w-[210px] sm:max-w-[280px]">
              {labelPrefix ? `${labelPrefix} · ` : ''}
              {lock ? `Locked: ${lockedDisplayName}` : `Auto-Rank #1: ${lockedDisplayName}`}
            </span>
          </span>
          {lock && (
            <span className="hidden truncate font-mono text-[10.5px] text-zinc-500 sm:inline">
              {lock.source === 'manual' ? 'Manual Lock' : 'Auto-Locked'} · {lock.providerLabel}
            </span>
          )}
        </div>

        {/* User Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPickerOpen((prev) => !prev)}
            className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
              pickerOpen
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
            }`}
            title="Manually pick and lock any discovered model from any enabled key"
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>Switch / Choose Model</span>
          </button>

          {lock ? (
            <button
              type="button"
              onClick={() => {
                onUnlockModel();
                setPickerOpen(false);
              }}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 text-[11px] font-medium text-amber-300 transition-colors hover:bg-amber-500/20 whitespace-nowrap"
              title="Clear sticky lock so the next request starts fresh from #1 top-ranked model"
            >
              <Unlock className="h-3 w-3" />
              <span>Unlock &amp; Retry Top Best</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 text-[10.5px] text-zinc-500 whitespace-nowrap">
              <RotateCcw className="h-3 w-3" />
              <span>Starts at #1 Best</span>
            </span>
          )}
        </div>
      </div>

      {/* Expandable Manual Model Picker */}
      {pickerOpen && (
        <div className="mt-2 flex flex-col gap-1.5 border-t border-zinc-800/80 pt-2 sm:flex-row sm:items-center">
          <label className="sr-only" htmlFor={`sticky-picker-${category}`}>
            Choose and lock model for {category}
          </label>
          <select
            id={`sticky-picker-${category}`}
            value={activeValue}
            onChange={(e) => handleSelectValue(e.target.value)}
            className="min-h-[36px] min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 font-mono text-[11.5px] text-zinc-100 focus:border-emerald-500 focus:outline-none"
          >
            <option value="" disabled>
              Select a ranked {category === 'text' ? 'Chat/Text' : 'Image/Video'} model to lock...
            </option>
            {options.map((opt, idx) => (
              <option key={opt.value} value={opt.value}>
                #{idx + 1} [{opt.tierLabel}] {opt.displayName} — {opt.providerLabel} ({opt.model})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setPickerOpen(false)}
            className="min-h-[34px] shrink-0 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-[11px] text-zinc-400 hover:text-zinc-200"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
}
