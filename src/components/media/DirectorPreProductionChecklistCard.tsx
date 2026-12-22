import {
  CheckCircle2,
  ClipboardCheck,
  Image as ImageIcon,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { ChangeEvent, useState } from 'react';
import {
  BRAND_PLACEMENT_OPTIONS,
  BrandPlacementMode,
  ScriptLanguageId,
} from '../../data/creatorPresets';
import {
  loadPersistedBgmMode,
  savePersistedBgmMode,
} from '../../services/customBgmStore';
import {
  loadSavedBrandProfile,
  saveBrandProfile,
} from '../../services/mp4DirectorService';
import { SavedCustomCharacterSelector } from './SavedCustomCharacterSelector';

export type ChecklistDurationId = '30s' | '45s' | '60s' | '3m';
export type ChecklistVoicePref = 'male' | 'female' | 'dialogue' | 'custom_audio';

export interface DirectorPreProductionBrief {
  topicAndGoal: string;
  duration: ChecklistDurationId;
  targetWords: number;
  language: ScriptLanguageId;
  voicePref: ChecklistVoicePref;
  bgmEnabled: boolean;
  brandName: string;
  brandLogoUrl: string;
  footerUrl: string;
  placementMode: BrandPlacementMode;
  customBrandShots: string;
  compileDirectlyToMp4: boolean;
}

interface DirectorPreProductionChecklistCardProps {
  initialTopic: string;
  categoryLabel?: string;
  subCategoryLabel?: string;
  onConfirmBrief: (brief: DirectorPreProductionBrief, promptText: string) => void;
  onCancel?: () => void;
}

const DURATION_OPTIONS: Array<{
  id: ChecklistDurationId;
  label: string;
  words: number;
  shotsHint: string;
}> = [
  { id: '30s', label: '30s Short', words: 66, shotsHint: '5–6 shots' },
  { id: '45s', label: '45s Reel', words: 99, shotsHint: '8–9 shots' },
  { id: '60s', label: '60s Short/Reel', words: 132, shotsHint: '10–12 shots' },
  { id: '3m', label: '3m YouTube', words: 396, shotsHint: '24–30 shots' },
];

const VOICE_OPTIONS: Array<{ id: ChecklistVoicePref; label: string }> = [
  { id: 'male', label: 'Male (Madhur)' },
  { id: 'female', label: 'Female (Swara)' },
  { id: 'dialogue', label: 'Dialogue (Both)' },
  { id: 'custom_audio', label: 'Custom Audio' },
];

const LANGUAGE_CHOICES: Array<{ id: ScriptLanguageId; label: string }> = [
  { id: 'hindi_devanagari', label: 'Hindi (हिन्दी)' },
  { id: 'hinglish', label: 'Hinglish' },
  { id: 'english', label: 'English' },
];

function buildBriefDirectorPrompt(
  brief: DirectorPreProductionBrief,
  categoryLabel?: string,
  subCategoryLabel?: string,
): string {
  const durationLabel =
    brief.duration === '3m'
      ? '3 minute (16:9 YouTube, ~396 words @ 2.2 words/sec)'
      : `${brief.duration} (9:16 vertical, ~${brief.targetWords} words @ 2.2 words/sec)`;
  const langLabel =
    brief.language === 'hindi_devanagari'
      ? 'Pure Hindi (Devanagari)'
      : brief.language === 'hinglish'
        ? 'Natural Hinglish'
        : 'English';
  const voiceLabel =
    brief.voicePref === 'dialogue'
      ? 'Dual-speaker Dialogue (Swara + Madhur)'
      : brief.voicePref === 'female'
        ? 'Female narrator (Swara)'
        : brief.voicePref === 'custom_audio'
          ? 'Custom uploaded audio (sync-ready shot pacing)'
          : 'Male narrator (Madhur)';
  const placementLabel =
    BRAND_PLACEMENT_OPTIONS.find((o) => o.id === brief.placementMode)?.label ||
    'Smart Script-Aware (Auto)';
  const brandSummary = brief.brandName.trim()
    ? `Brand="${brief.brandName.trim()}"${brief.footerUrl.trim() ? `, Website/Handle="${brief.footerUrl.trim()}"` : ''}${brief.brandLogoUrl ? ', Brand Logo attached' : ''}, Placement="${placementLabel}"${brief.placementMode === 'custom_shot_placement' && brief.customBrandShots.trim() ? ` (Shots: ${brief.customBrandShots.trim()})` : ''}`
    : `No brand overlay (Placement="${placementLabel}")`;

  const anglePrefix =
    categoryLabel || subCategoryLabel
      ? `Category/Angle: ${[categoryLabel, subCategoryLabel].filter(Boolean).join(' · ')}\n`
      : '';

  if (brief.compileDirectlyToMp4) {
    return `${anglePrefix}Pre-Production Brief Confirmed — Compile complete OmniFlow v5 Master Blueprint JSON & MP4 setup directly:
1. Topic & Goal: ${brief.topicAndGoal.trim()}
2. Target Duration & Language: ${durationLabel} | Language: ${langLabel}
3. Voice & BGM: ${voiceLabel} | BGM: ${brief.bgmEnabled ? 'ON' : 'OFF'}
4. Branding & Script Placement: ${brandSummary}
Ensure every shot has distinct narration, caption, durationSec (~2.2 words/sec), single-house astrological accuracy if Vedic, script-aware brand placement, and complete YouTube/Instagram/Facebook SEO metadata. Video banao.`;
  }

  return `${anglePrefix}Pre-Production Brief Confirmed — Let's finalize the shot-by-shot script before rendering:
1. Topic & Goal: ${brief.topicAndGoal.trim()}
2. Target Duration & Language: ${durationLabel} | Language: ${langLabel}
3. Voice & BGM: ${voiceLabel} | BGM: ${brief.bgmEnabled ? 'ON' : 'OFF'}
4. Branding & Script Placement: ${brandSummary}
First do a quick factual & logical check on this angle, then write the calibrated shot-by-shot script (~2.2 words/sec) with distinct Narration, On-Screen Caption, and 2.5D Visual/Prop cues so I can review or say "Apply to MP4 Studio".`;
}

export function DirectorPreProductionChecklistCard({
  initialTopic,
  categoryLabel,
  subCategoryLabel,
  onConfirmBrief,
  onCancel,
}: DirectorPreProductionChecklistCardProps) {
  const savedBrand = loadSavedBrandProfile();
  const initialBgmEnabled = loadPersistedBgmMode() !== 'none';

  const [topicAndGoal, setTopicAndGoal] = useState(initialTopic);
  const [duration, setDuration] = useState<ChecklistDurationId>('45s');
  const [language, setLanguage] = useState<ScriptLanguageId>(
    savedBrand.language === 'english' || savedBrand.language === 'hinglish'
      ? savedBrand.language
      : 'hindi_devanagari',
  );
  const [voicePref, setVoicePref] = useState<ChecklistVoicePref>('male');
  const [bgmEnabled, setBgmEnabled] = useState<boolean>(initialBgmEnabled);
  const [brandName, setBrandName] = useState<string>(savedBrand.brandName || '');
  const [brandLogoUrl, setBrandLogoUrl] = useState<string>(savedBrand.logoUrl || '');
  const [footerUrl, setFooterUrl] = useState<string>(savedBrand.websiteCta || '');
  const [placementMode, setPlacementMode] = useState<BrandPlacementMode>(
    savedBrand.placementMode || 'always_on',
  );
  const [customBrandShots, setCustomBrandShots] = useState<string>(
    savedBrand.customBrandShots || '',
  );
  const [logoError, setLogoError] = useState<string | null>(null);

  const selectedDurationMeta =
    DURATION_OPTIONS.find((d) => d.id === duration) || DURATION_OPTIONS[1];

  const handleUploadLogo = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 1_200_000) {
      setLogoError('Please choose a compact PNG/JPG/WebP logo under 1.2 MB.');
      return;
    }
    setLogoError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setBrandLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const commitBrief = (compileDirectlyToMp4: boolean) => {
    const cleanTopic =
      topicAndGoal.trim() ||
      initialTopic.trim() ||
      [categoryLabel, subCategoryLabel].filter(Boolean).join(' — ') ||
      'Creator Short Video';

    // Sync Brand Kit & BGM preference seamlessly across MP4 Director, Simple Mode & Pro Mode
    const currentSaved = loadSavedBrandProfile();
    saveBrandProfile({
      ...currentSaved,
      brandName: brandName.trim(),
      logoUrl: brandLogoUrl.trim(),
      websiteCta: footerUrl.trim(),
      placementMode,
      customBrandShots: customBrandShots.trim(),
      language,
    });
    if (!bgmEnabled) {
      savePersistedBgmMode('none');
    } else if (loadPersistedBgmMode() === 'none') {
      savePersistedBgmMode('auto_match');
    }

    const brief: DirectorPreProductionBrief = {
      topicAndGoal: cleanTopic,
      duration,
      targetWords: selectedDurationMeta.words,
      language,
      voicePref,
      bgmEnabled,
      brandName: brandName.trim(),
      brandLogoUrl: brandLogoUrl.trim(),
      footerUrl: footerUrl.trim(),
      placementMode,
      customBrandShots: customBrandShots.trim(),
      compileDirectlyToMp4,
    };

    const promptText = buildBriefDirectorPrompt(brief, categoryLabel, subCategoryLabel);
    onConfirmBrief(brief, promptText);
  };

  return (
    <div className="space-y-3 rounded-2xl border border-emerald-500/35 bg-zinc-900/90 p-3.5 sm:p-4">
      {/* Header + Quick "Use Smart Defaults & Proceed" Shortcut */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2.5">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-4 w-4 text-emerald-400" />
          <div>
            <h4 className="text-xs font-bold text-white">
              Pre-Production Checklist
              {subCategoryLabel ? ` · ${subCategoryLabel}` : ''}
            </h4>
            <p className="text-[10.5px] text-zinc-400">
              Lock duration (~2.2 words/sec), voice, BGM &amp; script-aware branding before compiling JSON/MP4.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => commitBrief(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/45 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 transition-colors hover:bg-amber-500/25"
          >
            <Zap className="h-3 w-3" />
            <span>Use Smart Defaults &amp; Proceed</span>
          </button>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              title="Close checklist"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-950 text-zinc-400 hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 1. Topic & Goal */}
      <div className="space-y-1">
        <label className="block text-[11px] font-semibold text-zinc-200">
          1. Topic &amp; Goal
        </label>
        <input
          type="text"
          value={topicAndGoal}
          onChange={(e) => setTopicAndGoal(e.target.value)}
          placeholder="Describe your exact video topic, angle, or key takeaway..."
          className="min-h-[36px] w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
        />
      </div>

      {/* 2. Target Duration & Language */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-zinc-200">2. Target Duration</span>
            <span className="font-mono text-[10px] text-emerald-300">
              ~{selectedDurationMeta.words} words · {selectedDurationMeta.shotsHint}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {DURATION_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDuration(opt.id)}
                className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                  duration === opt.id
                    ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <span className="block text-[11px] font-semibold text-zinc-200">
            Language
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {LANGUAGE_CHOICES.map((lc) => (
              <button
                key={lc.id}
                type="button"
                onClick={() => setLanguage(lc.id)}
                className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                  language === lc.id
                    ? 'border-sky-400/70 bg-sky-500/15 text-sky-200'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                {lc.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 3. Voice & BGM Preference */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
        <div className="space-y-1 sm:col-span-8">
          <span className="block text-[11px] font-semibold text-zinc-200">
            3. Voice Preference
          </span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {VOICE_OPTIONS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setVoicePref(v.id)}
                className={`rounded-lg border px-2 py-1.5 text-[10.5px] font-semibold transition-colors ${
                  voicePref === v.id
                    ? 'border-violet-400/70 bg-violet-500/15 text-violet-200'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1 sm:col-span-4">
          <span className="block text-[11px] font-semibold text-zinc-200">
            Background Music
          </span>
          <button
            type="button"
            onClick={() => setBgmEnabled((v) => !v)}
            className={`flex min-h-[32px] w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-bold transition-colors ${
              bgmEnabled
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                : 'border-zinc-700 bg-zinc-950 text-zinc-400'
            }`}
          >
            {bgmEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span>BGM: {bgmEnabled ? 'ON' : 'OFF'}</span>
          </button>
        </div>
      </div>

      {/* 4. Branding & Dynamic Script-Aware Placement */}
      <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/80 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-zinc-200">
            4. Branding &amp; Script Placement
          </span>
          <span className="text-[10px] text-zinc-500">
            Synced with Simple &amp; Pro Mode
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input
            type="text"
            value={brandName}
            onChange={(e) => setBrandName(e.target.value)}
            placeholder="Channel / Brand Name"
            className="min-h-[34px] rounded-lg border border-zinc-700/90 bg-zinc-900 px-2.5 text-[11.5px] text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
          />
          <input
            type="text"
            value={footerUrl}
            onChange={(e) => setFooterUrl(e.target.value)}
            placeholder="Website or @handle (optional)"
            className="min-h-[34px] rounded-lg border border-zinc-700/90 bg-zinc-900 px-2.5 text-[11.5px] text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
          />
          <div className="flex items-center gap-1.5">
            {brandLogoUrl ? (
              <img
                src={brandLogoUrl}
                alt="Brand logo"
                className="h-8 w-8 shrink-0 rounded-full border border-emerald-500/45 object-cover"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-dashed border-zinc-700 bg-zinc-900 text-zinc-500">
                <ImageIcon className="h-3.5 w-3.5" />
              </div>
            )}
            <label className="inline-flex min-h-[34px] flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-[11px] font-medium text-zinc-200 hover:border-emerald-500/50">
              <Upload className="h-3 w-3 text-emerald-400" />
              <span>{brandLogoUrl ? 'Change Logo' : 'Upload Logo'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleUploadLogo}
                className="hidden"
              />
            </label>
            {brandLogoUrl && (
              <button
                type="button"
                onClick={() => setBrandLogoUrl('')}
                title="Remove logo"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-rose-300"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        {logoError && <p className="text-[10px] text-amber-300">{logoError}</p>}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <select
            value={placementMode}
            onChange={(e) => setPlacementMode(e.target.value as BrandPlacementMode)}
            className="min-h-[34px] rounded-lg border border-zinc-700/90 bg-zinc-900 px-2.5 text-[11.5px] text-white outline-none focus:border-emerald-500"
          >
            {BRAND_PLACEMENT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          {placementMode === 'custom_shot_placement' ? (
            <input
              type="text"
              value={customBrandShots}
              onChange={(e) => setCustomBrandShots(e.target.value)}
              placeholder="Shot numbers (e.g. 1, 5, last)"
              className="min-h-[34px] rounded-lg border border-zinc-700/90 bg-zinc-900 px-2.5 text-[11.5px] text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
            />
          ) : (
            <p className="flex items-center text-[10.5px] leading-snug text-zinc-400">
              {BRAND_PLACEMENT_OPTIONS.find((o) => o.id === placementMode)?.hint}
            </p>
          )}
        </div>
      </div>

      {/* 5. Custom Saved Character Sprite Binding */}
      <SavedCustomCharacterSelector />

      {/* Confirm & Proceed Actions */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => commitBrief(false)}
          className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Review Script First</span>
        </button>
        <button
          type="button"
          onClick={() => commitBrief(true)}
          className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-zinc-950 transition-colors hover:bg-emerald-400"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>Compile v4 JSON &amp; MP4 Ready</span>
        </button>
      </div>
    </div>
  );
}
