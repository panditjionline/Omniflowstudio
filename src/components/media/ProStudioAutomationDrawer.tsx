import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CopyPlus,
  Download,
  FolderArchive,
  Hash,
  Layers,
  Loader2,
  Lock,
  Monitor,
  Play,
  Plus,
  Save,
  Sliders,
  Smartphone,
  Sparkles,
  Square,
  Trash2,
  Unlock,
  Upload,
  Volume2,
} from 'lucide-react';
import { ChangeEvent, useMemo, useRef, useState } from 'react';
import { CreatorBrandProfile } from '../../data/creatorPresets';
import { BgmMode, BrowserMotionThemeId } from '../../services/browserNativeMp4Engine';
import {
  NormalizedStoryboardDoc,
  RenderAspectRatio,
  StoryboardSceneItem,
} from '../../services/mp4DirectorService';
import {
  buildFullStudioBackupVaultJson,
  deleteProjectDraft,
  duplicateProjectDraft,
  generateDeterministicSocialSeoPack,
  loadProjectDrafts,
  restoreFullStudioBackupVaultJson,
  saveProjectDraft,
  StudioProjectDraft,
} from '../../services/studioVaultService';
import {
  buildPanchangStoryboardShot,
  buildPanchangTickerString,
  computeLiveVedicPanchang,
  TWELVE_RASHI_LIST,
} from '../../services/vedicPanchangService';

export interface BatchQueueStatus {
  running: boolean;
  currentIndex: number;
  total: number;
  currentTopic: string;
  percent: number;
  message: string;
  completedCount: number;
}

interface ProStudioAutomationDrawerProps {
  brand: CreatorBrandProfile;
  topic: string;
  narration: string;
  storyboard: NormalizedStoryboardDoc;
  jsonText: string;
  aspectRatio: RenderAspectRatio;
  motionTheme: BrowserMotionThemeId;
  bgmMode: BgmMode;
  enableOutro: boolean;
  onChangeEnableOutro: (v: boolean) => void;
  enableAutoSfx: boolean;
  onChangeEnableAutoSfx: (v: boolean) => void;
  enableLowerThird: boolean;
  onChangeEnableLowerThird: (v: boolean) => void;
  tickerText: string;
  onChangeTickerText: (v: string) => void;
  onChangeAspectRatio: (ratio: RenderAspectRatio) => void;
  aspectRatioLocked?: boolean;
  onToggleAspectRatioLock?: () => void;
  hasLoadedBlueprint?: boolean;
  onInsertStoryboardShot: (shot: StoryboardSceneItem) => void;
  onLoadDraft: (draft: StudioProjectDraft) => void;
  onVaultRestored: () => void;
  batchStatus: BatchQueueStatus;
  onStartBatchQueue: (topics: string[]) => void;
  onCancelBatchQueue: () => void;
}

type DrawerTabId = 'overlays' | 'panchang' | 'batch' | 'seo' | 'vault';

export function ProStudioAutomationDrawer({
  brand,
  topic,
  narration,
  storyboard,
  jsonText,
  aspectRatio,
  motionTheme,
  bgmMode,
  enableOutro,
  onChangeEnableOutro,
  enableAutoSfx,
  onChangeEnableAutoSfx,
  enableLowerThird,
  onChangeEnableLowerThird,
  tickerText,
  onChangeTickerText,
  onChangeAspectRatio,
  aspectRatioLocked = false,
  onToggleAspectRatioLock,
  hasLoadedBlueprint = false,
  onInsertStoryboardShot,
  onLoadDraft,
  onVaultRestored,
  batchStatus,
  onStartBatchQueue,
  onCancelBatchQueue,
}: ProStudioAutomationDrawerProps) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<DrawerTabId>('overlays');

  // Panchang state
  const [panchangDateIso, setPanchangDateIso] = useState<string>(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [panchangNotice, setPanchangNotice] = useState<string | null>(null);

  // Batch Factory state
  const [selectedRashis, setSelectedRashis] = useState<number[]>([0, 1, 2]);
  const [batchCustomTopics, setBatchCustomTopics] = useState<string>('');
  const [batchMode, setBatchMode] = useState<'rashi_12' | 'custom'>(() =>
    brand.visualPreset === 'vedic_astrology' ? 'rashi_12' : 'custom',
  );

  // SEO Copy state
  const [copiedSeoField, setCopiedSeoField] = useState<string | null>(null);

  // Drafts & Vault state
  const [drafts, setDrafts] = useState<StudioProjectDraft[]>(() => loadProjectDrafts());
  const [draftNameInput, setDraftNameInput] = useState<string>('');
  const [includeKeysInBackup, setIncludeKeysInBackup] = useState<boolean>(false);
  const [vaultNotice, setVaultNotice] = useState<string | null>(null);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const importVaultInputRef = useRef<HTMLInputElement | null>(null);

  const isHindi = brand.language === 'hindi_devanagari' || brand.language === 'hinglish';

  const panchang = useMemo(() => {
    const parsed = new Date(`${panchangDateIso}T09:00:00+05:30`);
    return computeLiveVedicPanchang(Number.isNaN(parsed.getTime()) ? new Date() : parsed);
  }, [panchangDateIso]);

  const seoPack = useMemo(
    () =>
      generateDeterministicSocialSeoPack({
        topic,
        narration,
        storyboard,
        brand,
        language: brand.language,
      }),
    [topic, narration, storyboard, brand],
  );

  const activeFeatureCount = [
    enableOutro,
    enableAutoSfx,
    enableLowerThird,
    tickerText.trim().length > 0,
  ].filter(Boolean).length;

  const handleCopyText = async (field: string, text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedSeoField(field);
      window.setTimeout(() => setCopiedSeoField(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleInsertPanchangCard = () => {
    const shot = buildPanchangStoryboardShot(panchang, isHindi);
    onInsertStoryboardShot(shot);
    setPanchangNotice(
      `Inserted live Panchang card (${panchang.pakshaHi} ${panchang.tithiHi} · ${panchang.nakshatraHi}) as Shot #1!`,
    );
  };

  const handleApplyPanchangTicker = () => {
    onChangeTickerText(buildPanchangTickerString(panchang, isHindi));
    setPanchangNotice('Applied live Panchang bar to Bottom Scrolling Ticker.');
  };

  const toggleRashiSelection = (idx: number) => {
    setSelectedRashis((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b),
    );
  };

  const resolvedBatchTopics = useMemo(() => {
    if (batchMode === 'rashi_12') {
      return selectedRashis.map((idx) => {
        const r = TWELVE_RASHI_LIST[idx];
        return isHindi
          ? `${r.hi} राशि (${r.en}) — आज का विशेष राशिफल, शुभ संकेत और अचूक उपाय`
          : `${r.en} (${r.hi} Rashi) Horoscope — Key Transit Insights & Remedy`;
      });
    }
    return batchCustomTopics
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length >= 3)
      .slice(0, 12);
  }, [batchMode, selectedRashis, batchCustomTopics, isHindi]);

  const handleSaveCurrentDraft = () => {
    const name =
      draftNameInput.trim() ||
      (topic || storyboard.title || brand.brandName || 'Untitled Project').slice(0, 48);
    const updated = saveProjectDraft({
      name,
      topic,
      narration,
      storyboardJson: jsonText,
      visualPreset: brand.visualPreset,
      language: brand.language,
      aspectRatio,
      motionTheme,
      bgmMode,
      enableOutro,
      enableAutoSfx,
      tickerText,
      enableLowerThird,
    });
    setDrafts(updated);
    setDraftNameInput('');
    setVaultNotice(`Saved draft "${name}" locally (${updated.length} saved).`);
    setVaultError(null);
  };

  const handleExportVault = async () => {
    try {
      const { json, keyCount, graphicCount, skillCount } =
        await buildFullStudioBackupVaultJson(includeKeysInBackup);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `omniflow-studio-vault-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setVaultNotice(
        `Exported Studio Backup Vault (${keyCount} settings, ${graphicCount} custom graphics, ${skillCount} visual skills).`,
      );
      setVaultError(null);
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Failed to export backup JSON.');
    }
  };

  const handleImportVaultFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const res = await restoreFullStudioBackupVaultJson(text);
        setDrafts(loadProjectDrafts());
        setVaultNotice(
          `Restored ${res.restoredKeys} studio settings, ${res.restoredGraphics} custom graphics & ${res.restoredSkills} visual skills.`,
        );
        setVaultError(null);
        onVaultRestored();
      } catch (err) {
        setVaultError(err instanceof Error ? err.message : 'Failed to import backup JSON.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-indigo-500/30 bg-zinc-900/75">
      {/* Collapsible Header Bar */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-zinc-800/45"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-indigo-400/40 bg-indigo-500/15 text-indigo-300">
            <Sliders className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-white">
                Pro Studio &amp; Automation Drawer
              </span>
              {activeFeatureCount > 0 && (
                <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                  {activeFeatureCount} Active
                </span>
              )}
              {batchStatus.running && (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                  <Loader2 className="h-2.5 w-2.5 animate-spin" />
                  <span>
                    Batch {batchStatus.currentIndex + 1}/{batchStatus.total}
                  </span>
                </span>
              )}
            </div>
            <p className="truncate text-[10.5px] text-zinc-400">
              Outro CTA · Auto-SFX · Ticker · Live Panchang · 12-Rashi Batch Factory · Social SEO ·
              Drafts &amp; Backup Vault
            </p>
          </div>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-zinc-400" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
        )}
      </button>

      {open && (
        <div className="space-y-3 border-t border-zinc-800/80 p-3.5 sm:p-4">
          {/* Sub-Tab Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(
              [
                { id: 'overlays' as DrawerTabId, label: 'Overlays & Resize', icon: Layers },
                { id: 'panchang' as DrawerTabId, label: 'Live Panchang', icon: Calendar },
                { id: 'batch' as DrawerTabId, label: 'Batch Factory', icon: Sparkles },
                { id: 'seo' as DrawerTabId, label: 'Social SEO Pack', icon: Hash },
                { id: 'vault' as DrawerTabId, label: 'Drafts & Vault', icon: FolderArchive },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-indigo-400/60 bg-indigo-500/20 text-indigo-100'
                      : 'border-zinc-800 bg-zinc-950/75 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: Overlays, Outro, SFX, Ticker & 1-Click Smart Aspect Resize */}
          {activeTab === 'overlays' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/75 p-3 hover:border-zinc-700">
                  <input
                    type="checkbox"
                    checked={enableOutro}
                    onChange={(e) => onChangeEnableOutro(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-emerald-500"
                  />
                  <div>
                    <div className="text-[11.5px] font-semibold text-white">
                      3.5s End-Screen Outro CTA
                    </div>
                    <p className="mt-0.5 text-[10px] text-zinc-400">
                      Animated logo ring, Subscribe/Follow pulse &amp; website badge after final shot
                    </p>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/75 p-3 hover:border-zinc-700">
                  <input
                    type="checkbox"
                    checked={enableAutoSfx}
                    onChange={(e) => onChangeEnableAutoSfx(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-emerald-500"
                  />
                  <div>
                    <div className="flex items-center gap-1 text-[11.5px] font-semibold text-white">
                      <Volume2 className="h-3 w-3 text-amber-400" />
                      <span>Cinema SFX: {enableAutoSfx ? 'ON' : 'OFF'}</span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-zinc-400">
                      Scene-synced Soft Whoosh, Cosmic Chime, Rising Tone &amp; Vedic bronze bell
                    </p>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/75 p-3 hover:border-zinc-700">
                  <input
                    type="checkbox"
                    checked={enableLowerThird}
                    onChange={(e) => onChangeEnableLowerThird(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-emerald-500"
                  />
                  <div>
                    <div className="text-[11.5px] font-semibold text-white">
                      Periodic Lower-Third Handle
                    </div>
                    <p className="mt-0.5 text-[10px] text-zinc-400">
                      Sleek broadcast-style brand handle slides in smoothly every 14 seconds
                    </p>
                  </div>
                </label>
              </div>

              {/* Bottom Scrolling Info / Mantra Ticker */}
              <div className="space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-white">
                    Bottom Scrolling Info / Mantra Ticker Bar (Optional)
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeTickerText(buildPanchangTickerString(panchang, isHindi))
                      }
                      className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-500/20"
                    >
                      Fill Today&apos;s Panchang
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeTickerText(
                          isHindi
                            ? `${brand.brandName} • ${brand.websiteCta || 'अधिक जानकारी के लिए फॉलो करें'} • सटीक व प्रामाणिक मार्गदर्शन`
                            : `${brand.brandName} • ${brand.websiteCta || 'Follow for daily guides'} • New Videos Weekly`,
                        )
                      }
                      className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300 hover:text-white"
                    >
                      Brand Ticker
                    </button>
                    {tickerText && (
                      <button
                        type="button"
                        onClick={() => onChangeTickerText('')}
                        className="rounded-md border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-200"
                      >
                        Off
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  value={tickerText}
                  onChange={(e) => onChangeTickerText(e.target.value)}
                  placeholder={
                    isHindi
                      ? 'खाली छोड़ें या नीचे चलने वाला पंचांग / मंत्र / चैनल टिकर लिखें...'
                      : 'Leave empty or enter scrolling info / news / mantra ticker text...'
                  }
                  className="min-h-[36px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-400 focus:outline-none"
                />
              </div>

              {/* 1-Click Smart Aspect Resize */}
              <div className="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-950/75 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold text-white">
                      1-Click Smart Aspect Resize (Zero Storyboard Rebuild)
                    </span>
                    {onToggleAspectRatioLock && (
                      <button
                        type="button"
                        aria-pressed={aspectRatioLocked}
                        onClick={onToggleAspectRatioLock}
                        title={
                          aspectRatioLocked
                            ? 'Aspect ratio locked — imported JSON formats will not override your selection'
                            : 'Click to lock manual aspect ratio against JSON auto-sync'
                        }
                        className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                          aspectRatioLocked
                            ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {aspectRatioLocked ? (
                          <Lock className="h-2.5 w-2.5" />
                        ) : (
                          <Unlock className="h-2.5 w-2.5" />
                        )}
                        <span>
                          {aspectRatioLocked ? 'Locked' : hasLoadedBlueprint ? 'JSON Auto' : 'Unlocked'}
                        </span>
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-zinc-400">
                    Instantly adapts safe zones, font scaling, karaoke width &amp; Cover PNG
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: '9:16' as RenderAspectRatio, label: '9:16 Reel', icon: Smartphone },
                      { id: '4:5' as RenderAspectRatio, label: '4:5 IG Feed', icon: Smartphone },
                      { id: '1:1' as RenderAspectRatio, label: '1:1 Square', icon: Square },
                      { id: '16:9' as RenderAspectRatio, label: '16:9 Wide', icon: Monitor },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = aspectRatio === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeAspectRatio(opt.id)}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                          active
                            ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Live Offline Lahiri Panchang & Gochar Card */}
          {activeTab === 'panchang' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-amber-200">
                    Offline Lahiri Ayanamsa Panchang Calculator
                  </div>
                  <p className="text-[10.5px] text-zinc-400">
                    100% deterministic solar-lunar ephemeris math · works completely offline
                  </p>
                </div>
                <input
                  type="date"
                  value={panchangDateIso}
                  onChange={(e) => setPanchangDateIso(e.target.value)}
                  className="min-h-[34px] rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { k: 'वार (Vaar)', v: `${panchang.vaarHi} · ${panchang.vaarEn}` },
                  { k: 'तिथि (Tithi)', v: `${panchang.pakshaHi} ${panchang.tithiHi}` },
                  { k: 'नक्षत्र (Nakshatra)', v: `${panchang.nakshatraHi} (${panchang.nakshatraEn})` },
                  { k: 'योग (Yoga)', v: `${panchang.yogaHi} (${panchang.yogaEn})` },
                  { k: 'चन्द्र राशि (Moon)', v: `${panchang.moonRashiHi} (${panchang.moonRashiEn})` },
                  { k: 'सूर्य राशि (Sun)', v: `${panchang.sunRashiHi} (${panchang.sunRashiEn})` },
                  { k: 'राहुकाल (Rahu Kaal)', v: panchang.rahuKaal },
                  { k: 'अभिजित मुहूर्त', v: panchang.abhijitMuhurat },
                ].map((cell) => (
                  <div
                    key={cell.k}
                    className="rounded-xl border border-amber-500/20 bg-zinc-950/80 p-2.5"
                  >
                    <div className="text-[10px] font-medium text-amber-300/85">{cell.k}</div>
                    <div className="mt-0.5 text-[11.5px] font-semibold text-white">{cell.v}</div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleInsertPanchangCard}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 text-xs font-bold text-zinc-950 hover:bg-amber-300"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Insert Today&apos;s Panchang Card as Shot #1</span>
                </button>
                <button
                  type="button"
                  onClick={handleApplyPanchangTicker}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Use as Bottom Scrolling Ticker</span>
                </button>
              </div>

              {panchangNotice && (
                <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>{panchangNotice}</span>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: 12-Rashi / Multi-Topic Batch Video Factory */}
          {activeTab === 'batch' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-white">
                    Sequential Batch Video Factory (Auto-Download + 2s RAM Cleanup)
                  </div>
                  <p className="text-[10.5px] text-zinc-400">
                    Generates storyboard &amp; encodes each MP4 sequentially with active Brand,
                    Theme, BGM &amp; Overlays
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
                  <button
                    type="button"
                    onClick={() => setBatchMode('rashi_12')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                      batchMode === 'rashi_12'
                        ? 'bg-amber-500/20 text-amber-200'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    12-Rashi Horoscope
                  </button>
                  <button
                    type="button"
                    onClick={() => setBatchMode('custom')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                      batchMode === 'custom'
                        ? 'bg-sky-500/20 text-sky-200'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Custom Topics
                  </button>
                </div>
              </div>

              {batchMode === 'rashi_12' ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>Select Rashis ({selectedRashis.length}/12 selected)</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedRashis(TWELVE_RASHI_LIST.map((r) => r.index))}
                        className="text-amber-300 hover:underline"
                      >
                        Select All 12
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedRashis([0, 1, 2])}
                        className="text-zinc-400 hover:text-white"
                      >
                        First 3
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                    {TWELVE_RASHI_LIST.map((r) => {
                      const active = selectedRashis.includes(r.index);
                      return (
                        <button
                          key={r.index}
                          type="button"
                          disabled={batchStatus.running}
                          onClick={() => toggleRashiSelection(r.index)}
                          className={`rounded-lg border px-2 py-1.5 text-center text-[11px] font-medium transition-colors disabled:opacity-50 ${
                            active
                              ? 'border-amber-400/65 bg-amber-500/20 text-amber-100'
                              : 'border-zinc-800 bg-zinc-950/75 text-zinc-400 hover:border-zinc-700'
                          }`}
                        >
                          <div>{r.hi}</div>
                          <div className="text-[9.5px] opacity-75">{r.en}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <textarea
                  value={batchCustomTopics}
                  onChange={(e) => setBatchCustomTopics(e.target.value)}
                  disabled={batchStatus.running}
                  rows={4}
                  placeholder={
                    isHindi
                      ? 'हर लाइन में 1 वीडियो टॉपिक लिखें (अधिकतम 12):\nUPI फ्रॉड से बचने के 3 नियम\nस्मार्टफोन बैटरी लाइफ दोगुनी कैसे करें\nआर्टिफिशियल इंटेलिजेंस का भविष्य'
                      : 'Enter 1 video topic per line (up to 12):\n3 Hidden Smartphone Privacy Settings\nHow Encryption Protects Online Payments\nHistory of Modern Microchips'
                  }
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
                />
              )}

              <div className="flex flex-wrap items-center gap-2">
                {batchStatus.running ? (
                  <button
                    type="button"
                    onClick={onCancelBatchQueue}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-500/15 px-3.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>Stop Batch Queue</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={resolvedBatchTopics.length === 0}
                    onClick={() => onStartBatchQueue(resolvedBatchTopics)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-500 px-4 text-xs font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>
                      Run Batch Queue ({resolvedBatchTopics.length} MP4
                      {resolvedBatchTopics.length === 1 ? '' : 's'})
                    </span>
                  </button>
                )}
                <span className="text-[10.5px] text-zinc-400">
                  Tip: Keep tab active while batch renders; each MP4 downloads automatically.
                </span>
              </div>

              {(batchStatus.running || batchStatus.message) && (
                <div className="space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-950/90 p-3">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-medium text-zinc-200">
                      {batchStatus.message}
                    </span>
                    <span className="shrink-0 font-mono text-emerald-300">
                      {batchStatus.completedCount}/{batchStatus.total} done
                    </span>
                  </div>
                  {batchStatus.running && (
                    <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-150"
                        style={{ width: `${Math.max(4, Math.min(100, batchStatus.percent))}%` }}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Auto Social SEO Pack */}
          {activeTab === 'seo' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">
                  Auto-Generated Social SEO Pack (YouTube Shorts · Reels · X)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(
                      'full',
                      `${seoPack.title}\n\n${seoPack.description}\n\n${seoPack.hashtags.join(' ')}\n\nPinned Comment:\n${seoPack.pinnedComment}`,
                    )
                  }
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-emerald-500 px-3 text-[11px] font-bold text-zinc-950 hover:bg-emerald-400"
                >
                  {copiedSeoField === 'full' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedSeoField === 'full' ? 'Copied All!' : 'Copy Full Pack'}</span>
                </button>
              </div>

              {[
                { key: 'title', label: 'Viral Title', value: seoPack.title },
                { key: 'desc', label: 'SEO Description', value: seoPack.description },
                { key: 'tags', label: 'Hashtags', value: seoPack.hashtags.join(' ') },
                { key: 'pin', label: 'Pinned Comment', value: seoPack.pinnedComment },
              ].map((block) => (
                <div
                  key={block.key}
                  className="space-y-1 rounded-xl border border-zinc-800 bg-zinc-950/80 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-semibold text-indigo-300">
                      {block.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyText(block.key, block.value)}
                      className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-300 hover:text-white"
                    >
                      {copiedSeoField === block.key ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedSeoField === block.key ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="whitespace-pre-line text-[11px] leading-relaxed text-zinc-200">
                    {block.value}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* TAB 5: Local Project Drafts Library & Full Studio Backup Vault */}
          {activeTab === 'vault' && (
            <div className="space-y-3">
              {/* Save Current Project Draft */}
              <div className="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-950/80 p-3 sm:flex-row">
                <input
                  type="text"
                  value={draftNameInput}
                  onChange={(e) => setDraftNameInput(e.target.value)}
                  placeholder="Draft name (optional — defaults to topic)"
                  className="min-h-[36px] flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveCurrentDraft}
                  className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save Draft</span>
                </button>
              </div>

              {/* Saved Drafts List */}
              {drafts.length > 0 ? (
                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {drafts.map((d) => (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/75 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-white">{d.name}</div>
                        <div className="text-[10px] text-zinc-400">
                          {d.aspectRatio} · {d.motionTheme} ·{' '}
                          {new Date(d.updatedAt).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadDraft(d);
                            setVaultNotice(`Loaded project draft "${d.name}".`);
                          }}
                          className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[10.5px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => setDrafts(duplicateProjectDraft(d.id))}
                          title="Duplicate draft"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white"
                        >
                          <CopyPlus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDrafts(deleteProjectDraft(d.id))}
                          title="Delete draft"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-zinc-800 py-4 text-center text-[11px] text-zinc-500">
                  No local project drafts saved yet. Click Save Draft above to snapshot your current
                  script, shots &amp; settings.
                </p>
              )}

              {/* 1-Click Full Studio Backup Vault (.json) */}
              <div className="space-y-2 rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-indigo-100">
                      1-Click Full Studio Backup Vault (.json)
                    </div>
                    <p className="text-[10px] text-zinc-400">
                      Export or restore all Brand Profiles, Audio Prefs, Saved Drafts &amp; Studio
                      Settings across devices
                    </p>
                  </div>
                  <label className="flex cursor-pointer items-center gap-1.5 text-[10.5px] text-zinc-300">
                    <input
                      type="checkbox"
                      checked={includeKeysInBackup}
                      onChange={(e) => setIncludeKeysInBackup(e.target.checked)}
                      className="h-3.5 w-3.5 accent-indigo-400"
                    />
                    <span>Include saved API keys</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportVault}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-indigo-400/50 bg-indigo-500/20 px-3 text-xs font-semibold text-indigo-100 hover:bg-indigo-500/30"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export Backup JSON</span>
                  </button>
                  <input
                    ref={importVaultInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleImportVaultFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => importVaultInputRef.current?.click()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Import Backup JSON</span>
                  </button>
                </div>
              </div>

              {vaultNotice && (
                <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>{vaultNotice}</span>
                </div>
              )}
              {vaultError && <p className="text-[11px] text-rose-300">{vaultError}</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
