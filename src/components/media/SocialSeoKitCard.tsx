import { Check, ChevronDown, ChevronUp, Copy, Hash, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { ViralSocialSeoPack } from '../../services/socialSeoGenerator';

interface SocialSeoKitCardProps {
  seoPack: ViralSocialSeoPack;
  defaultExpanded?: boolean;
  compact?: boolean;
  syncedToJson?: boolean;
  onSyncToJson?: () => void;
}

type CopySlot = 'title' | 'desc_tags' | 'all' | null;

export function SocialSeoKitCard({
  seoPack,
  defaultExpanded = false,
  compact = false,
  syncedToJson = true,
  onSyncToJson,
}: SocialSeoKitCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [copiedSlot, setCopiedSlot] = useState<CopySlot>(null);

  const copyText = (slot: Exclude<CopySlot, null>, text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedSlot(slot);
    window.setTimeout(() => {
      setCopiedSlot((curr) => (curr === slot ? null : curr));
    }, 1800);
  };

  return (
    <div
      className={`rounded-xl border border-amber-500/30 bg-zinc-950/90 ${
        compact ? 'text-[11px]' : 'text-xs'
      }`}
    >
      {/* Collapsible Header */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors hover:bg-zinc-900/60"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-amber-200">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>YouTube / Instagram / Facebook SEO Kit</span>
          </span>
          <span className="rounded border border-zinc-700/80 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
            {seoPack.titleCharCount}c Title · {seoPack.descriptionWordCount}w Desc ·{' '}
            {seoPack.hashtags.length} Tags
          </span>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] font-medium text-zinc-400">
          <span>{expanded ? 'Hide' : 'Open SEO Kit'}</span>
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </span>
      </button>

      {/* Expanded SEO Body */}
      {expanded && (
        <div className="space-y-3 border-t border-zinc-800/90 px-3 pb-3 pt-2.5">
          {/* One-Click Copy Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => copyText('title', seoPack.title)}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 transition-colors hover:border-amber-500/50 hover:text-amber-200"
              >
                {copiedSlot === 'title' ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>{copiedSlot === 'title' ? 'Title Copied' : 'Copy Title'}</span>
              </button>

              <button
                type="button"
                onClick={() => copyText('desc_tags', seoPack.descriptionAndHashtagsCopyText)}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 transition-colors hover:border-sky-500/50 hover:text-sky-200"
              >
                {copiedSlot === 'desc_tags' ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>
                  {copiedSlot === 'desc_tags'
                    ? 'Copied!'
                    : 'Copy Description + Hashtags'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => copyText('all', seoPack.fullCopyText)}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/45 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-100 transition-colors hover:bg-amber-500/25"
              >
                {copiedSlot === 'all' ? (
                  <Check className="h-3 w-3 text-emerald-300" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>{copiedSlot === 'all' ? 'All Copied!' : 'Copy All'}</span>
              </button>
            </div>

            {onSyncToJson ? (
              <button
                type="button"
                onClick={onSyncToJson}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                  syncedToJson
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                    : 'border-indigo-500/45 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25'
                }`}
              >
                <Check className="h-3 w-3" />
                <span>{syncedToJson ? 'Synced to JSON' : 'Sync to JSON'}</span>
              </button>
            ) : (
              <span className="text-[10px] font-medium text-emerald-400/90">
                Synced with JSON
              </span>
            )}
          </div>

          {/* 1. SEO Title */}
          <div className="space-y-1 rounded-lg border border-zinc-800/90 bg-zinc-900/60 p-2.5">
            <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
              <span>SEO Title (60–85 chars)</span>
              <span
                className={
                  seoPack.titleCharCount >= 58 && seoPack.titleCharCount <= 86
                    ? 'text-emerald-400'
                    : 'text-amber-300'
                }
              >
                {seoPack.titleCharCount} chars
              </span>
            </div>
            <p className="select-all text-xs font-semibold leading-snug text-white">
              {seoPack.title}
            </p>
          </div>

          {/* 2. Long-Form Structured Description */}
          <div className="space-y-1 rounded-lg border border-zinc-800/90 bg-zinc-900/60 p-2.5">
            <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
              <span>Structured Long-Form Description (150–300 words)</span>
              <span
                className={
                  seoPack.descriptionWordCount >= 145 && seoPack.descriptionWordCount <= 305
                    ? 'text-emerald-400'
                    : 'text-amber-300'
                }
              >
                {seoPack.descriptionWordCount} words
              </span>
            </div>
            <div className="max-h-56 overflow-y-auto whitespace-pre-line select-all pr-1 text-[11px] leading-relaxed text-zinc-200">
              {seoPack.description}
            </div>
          </div>

          {/* 3. Targeted Non-Random Hashtags */}
          <div className="space-y-1 rounded-lg border border-zinc-800/90 bg-zinc-900/60 p-2.5">
            <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Hash className="h-3 w-3 text-sky-400" />
                <span>Targeted Hashtags ({seoPack.hashtags.length})</span>
              </span>
              <span className="text-sky-300">YT Shorts · IG Reels · FB Reels</span>
            </div>
            <p className="select-all text-[11px] font-medium leading-relaxed text-sky-300">
              {seoPack.hashtagsLine}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
