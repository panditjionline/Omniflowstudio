import {
  BookOpen,
  Brain,
  Bug,
  Clapperboard,
  Code2,
  Globe,
  MessageCircle,
  Mic,
  PanelRight,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Video,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Mp4StudioAutoFlowPrefs } from '../data/creatorPresets';
import { KEYLESS_POLLINATIONS_ID } from '../services/llmClient';
import { SelectableModelOption } from '../services/modelRouter';
import {
  ApiKeyEntry,
  AssistantPresetId,
  CustomSkill,
  StickyModelLock,
} from '../types/studio';
import { PWAInstallButton } from './PWAInstallButton';
import { QuickHelpButton } from './QuickHelpButton';
import { StickyModelLockBar } from './StickyModelLockBar';

const AUTO_HIDE_STORAGE_KEY = 'omniflow_tools_drawer_autohide_v1';
const PINNED_PROMPTS_STORAGE_KEY = 'omniflow_pinned_prompts_v1';

export interface ToolkitPresetMeta {
  id: AssistantPresetId;
  label: string;
  shortLabel: string;
  emoji: string;
  icon: typeof Code2;
  placeholder: string;
  samplePrompts: string[];
}

export const TOOLKIT_PRESETS: ToolkitPresetMeta[] = [
  {
    id: 'normal_chat',
    label: 'Normal Chat (Analytical Advisor)',
    shortLabel: 'Normal Chat',
    emoji: '💬',
    icon: MessageCircle,
    placeholder: 'Ask any question logically (No coding tools)...',
    samplePrompts: [
      'Compare launching a solo SaaS app vs a freelance agency with clear logical pros, cons, and risk analysis.',
      'Give a structured, objective framework to evaluate a major career or business decision.',
    ],
  },
  {
    id: 'web_builder',
    label: 'Full-Stack Web Builder',
    shortLabel: 'Web Builder',
    emoji: '🛠️',
    icon: Code2,
    placeholder: 'Describe a mobile app, component or layout update...',
    samplePrompts: [
      'Add a circular SVG progress ring and gentle Web Audio completion chime to the focus timer.',
      'Build a mobile expense tracker with category totals, search, and localStorage persistence.',
    ],
  },
  {
    id: 'bug_fixer',
    label: 'Bug Fixer',
    shortLabel: 'Bug Fixer',
    emoji: '🐛',
    icon: Bug,
    placeholder: 'Describe a mobile app, component or layout update...',
    samplePrompts: [
      'Inspect the preview console and audit index.html, style.css, and app.js for runtime or layout bugs.',
      'Fix mobile touch sizing and prevent horizontal overflow on 375px screens.',
    ],
  },
  {
    id: 'seo_schema',
    label: 'SEO & JSON-LD Schema',
    shortLabel: 'SEO Schema',
    emoji: '🌐',
    icon: Globe,
    placeholder: 'Describe a mobile app, component or layout update...',
    samplePrompts: [
      'Generate valid WebApplication JSON-LD, OpenGraph meta tags, sitemap.xml, and robots.txt for the workspace.',
      'Optimize page headings, meta descriptions, and FAQPage structured data for better search snippets.',
    ],
  },
  {
    id: 'script_writer',
    label: 'Video / Voiceover Script Writer',
    shortLabel: 'Script Writer',
    emoji: '🎙️',
    icon: Mic,
    placeholder: 'Topic, language (English/Hindi/Hinglish), and video duration...',
    samplePrompts: [
      'Write a crisp 45-second YouTube Shorts voiceover script in Hinglish introducing a minimalist focus timer app.',
      'Write an energetic 60-second product launch narration script in English with pacing cues.',
    ],
  },
  {
    id: 'mp4_director',
    label: 'MP4 Studio AI Director',
    shortLabel: 'MP4 Studio Director',
    emoji: '🎬',
    icon: Clapperboard,
    placeholder:
      'Describe any video topic or animation instruction (e.g. Pandit Ji Online ke liye Shani sade sati par 1 min Hindi reel)...',
    samplePrompts: [
      'Daily life ke 3 aise smart habits jo har insaan ki productivity badha sakte hain — 45s crisp Hindi reel banao',
      'AI aur Quantum Computing kaise kaam karta hai? Aasan Hindi me visual diagrams ke saath 1 min explainer reel banao',
      'Ek hi samay janme do doston ki kahani jisme ek ne kismat ko kosa aur dusre ne mehnat se taqdeer badal di — 50s Hindi story reel banao',
      'SIP aur Compounding ki taqat: ₹5,000 mahine se crorepati banne ka asli ganit — 45s Finance & Facts Hindi reel banao',
      'Jab har rasta band dikhe aur himmat tootne lage, tab ye ek niyam yaad rakhna — 40s high-impact Hindi motivation reel banao',
      'Pandit Ji Online ke liye Shani sade sati aur Kundli ke 10ve bhav ke prabhav par 1 min ki Hindi Jyotish reel banao',
      'Kisi bhi naye topic ya product ke liye clean modern visuals aur crisp Hindi voiceover ke saath 45s custom video banao',
    ],
  },
];

interface PinnedPromptItem {
  id: string;
  label: string;
  text: string;
}

const DEFAULT_PINNED_PROMPTS: PinnedPromptItem[] = [
  {
    id: 'pin_pros_cons',
    label: 'Pros & Cons Matrix',
    text: 'Analyze this topic objectively in concise bullet points with clear Pros, Cons, Risks, and a logical recommendation: ',
  },
  {
    id: 'pin_first_principles',
    label: 'First-Principles Breakdown',
    text: 'Break this down from first principles into step-by-step logical points without jargon: ',
  },
  {
    id: 'pin_mobile_ui',
    label: 'Mobile UI Audit',
    text: 'Audit the current workspace layout for mobile responsiveness, tap targets, and clean visual hierarchy.',
  },
];

function loadAutoHidePreference(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_HIDE_STORAGE_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

function loadPinnedPrompts(): PinnedPromptItem[] {
  try {
    const raw = localStorage.getItem(PINNED_PROMPTS_STORAGE_KEY);
    if (!raw) return DEFAULT_PINNED_PROMPTS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    return DEFAULT_PINNED_PROMPTS;
  } catch {
    return DEFAULT_PINNED_PROMPTS;
  }
}

interface StudioToolsDrawerProps {
  open: boolean;
  onClose: () => void;
  sessionTitle: string;
  hasMessages: boolean;
  keys: ApiKeyEntry[];
  preferredKeyId: string;
  onPreferredKeyChange: (keyId: string) => void;
  onSwitchKeyModel: (keyId: string, model: string) => void;
  lockedTextModel: StickyModelLock | null;
  onLockTextModel: (option: SelectableModelOption) => void;
  onUnlockTextModel: () => void;
  activePreset: AssistantPresetId;
  onSelectPreset: (preset: AssistantPresetId) => void;
  enableTools: boolean;
  onToggleTools: (enabled: boolean) => void;
  webSearchEnabled: boolean;
  onToggleWebSearch: (enabled: boolean) => void;
  activeMemoriesCount: number;
  skills: CustomSkill[];
  activeSkillId: string | null;
  onSelectActiveSkill: (id: string | null) => void;
  onOpenMemory: () => void;
  onOpenSkills: () => void;
  onOpenSeoModal: () => void;
  onOpenUserGuide?: () => void;
  onClearChat: () => void;
  onUsePinnedPrompt: (promptText: string) => void;
  canSplitPreview: boolean;
  desktopSplitPreview: boolean;
  onToggleDesktopSplitPreview: () => void;
  autoFlowPrefs?: Mp4StudioAutoFlowPrefs;
  onChangeAutoFlowPrefs?: (prefs: Mp4StudioAutoFlowPrefs) => void;
  onOpenMp4Studio?: () => void;
}

export function StudioToolsDrawer({
  open,
  onClose,
  sessionTitle,
  hasMessages,
  keys,
  preferredKeyId,
  onPreferredKeyChange,
  onSwitchKeyModel,
  lockedTextModel,
  onLockTextModel,
  onUnlockTextModel,
  activePreset,
  onSelectPreset,
  enableTools,
  onToggleTools,
  webSearchEnabled,
  onToggleWebSearch,
  activeMemoriesCount,
  skills,
  activeSkillId,
  onSelectActiveSkill,
  onOpenMemory,
  onOpenSkills,
  onOpenSeoModal,
  onOpenUserGuide,
  onClearChat,
  onUsePinnedPrompt,
  canSplitPreview,
  desktopSplitPreview,
  onToggleDesktopSplitPreview,
  autoFlowPrefs,
  onChangeAutoFlowPrefs,
  onOpenMp4Studio,
}: StudioToolsDrawerProps) {
  const [autoHideAfterSelect, setAutoHideAfterSelect] = useState<boolean>(() =>
    loadAutoHidePreference(),
  );
  const [pinnedPrompts, setPinnedPrompts] = useState<PinnedPromptItem[]>(() =>
    loadPinnedPrompts(),
  );
  const [addingPrompt, setAddingPrompt] = useState(false);
  const [newPromptLabel, setNewPromptLabel] = useState('');
  const [newPromptText, setNewPromptText] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(AUTO_HIDE_STORAGE_KEY, String(autoHideAfterSelect));
    } catch {
      // ignore storage errors
    }
  }, [autoHideAfterSelect]);

  useEffect(() => {
    try {
      localStorage.setItem(PINNED_PROMPTS_STORAGE_KEY, JSON.stringify(pinnedPrompts));
    } catch {
      // ignore storage errors
    }
  }, [pinnedPrompts]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const enabledKeys = keys.filter((k) => k.enabled && k.apiKey.trim().length > 0);
  const pinnedSkills = skills.filter((s) => s.pinned);
  const isNormalChat = activePreset === 'normal_chat';
  const isMp4DirectorMode = activePreset === 'mp4_director';

  const targetKey =
    preferredKeyId !== 'auto' && preferredKeyId !== KEYLESS_POLLINATIONS_ID
      ? enabledKeys.find((k) => k.id === preferredKeyId)
      : enabledKeys[0];
  const modelChoices = targetKey?.supportedModels;

  const maybeAutoHide = () => {
    if (autoHideAfterSelect) {
      onClose();
    }
  };

  const handleSaveNewPinnedPrompt = () => {
    const label = newPromptLabel.trim();
    const text = newPromptText.trim();
    if (!label || !text) return;
    setPinnedPrompts((prev) => [
      { id: `pin_${Date.now()}`, label, text },
      ...prev,
    ]);
    setNewPromptLabel('');
    setNewPromptText('');
    setAddingPrompt(false);
  };

  const handleRemovePinnedPrompt = (id: string) => {
    setPinnedPrompts((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <div className="fixed inset-0 z-[95] flex flex-col">
      {/* Semi-transparent Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Expandable Overlay Panel anchored cleanly below 1-row top bar */}
      <div
        role="dialog"
        aria-label="Studio Tools and Controls"
        className="relative z-10 mx-auto mt-12 w-full max-w-3xl overflow-hidden rounded-b-2xl border-x border-b border-zinc-800 bg-[#0b101b]/98 shadow-2xl backdrop-blur-xl"
      >
        <div className="max-h-[calc(100dvh-4.5rem)] space-y-3.5 overflow-y-auto px-4 py-3.5">
          {/* Drawer Header + Auto-Hide Switch */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold tracking-wide text-zinc-100 uppercase">
                🎛️ Studio Controls
              </span>
              <span className="truncate max-w-[140px] rounded bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-400">
                {sessionTitle}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <QuickHelpButton topic="chat" size="sm" />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1 text-[11px] font-medium text-zinc-300 select-none">
                <input
                  type="checkbox"
                  checked={autoHideAfterSelect}
                  onChange={(e) => setAutoHideAfterSelect(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-zinc-700 bg-zinc-950 accent-emerald-500"
                />
                <span>Auto-hide after selection</span>
              </label>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Tools Drawer"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* 1. Mode Pills (💬 Normal Chat first) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
              <span>Assistant Mode</span>
              <span className="font-normal normal-case text-zinc-500">
                {isNormalChat
                  ? 'Zero-code logical advisor'
                  : isMp4DirectorMode
                    ? 'Video idea → MP4 Studio AI Director'
                    : 'Workspace coding & creation'}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Assistant Mode">
              {TOOLKIT_PRESETS.map((preset) => {
                const active = activePreset === preset.id;
                const isNormal = preset.id === 'normal_chat';
                const isDirector = preset.id === 'mp4_director';
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      onSelectPreset(preset.id);
                      maybeAutoHide();
                    }}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? isNormal
                          ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                          : isDirector
                            ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                            : 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                    }`}
                  >
                    <span aria-hidden="true">{preset.emoji}</span>
                    <span>{preset.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Provider Fallback & Model Selector */}
          <div className="space-y-2 rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-2.5">
            <div className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
              Provider Fallback &amp; Model
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                aria-label="Provider Fallback Route"
                value={preferredKeyId}
                onChange={(e) => {
                  onPreferredKeyChange(e.target.value);
                  maybeAutoHide();
                }}
                className="min-h-[38px] w-full truncate rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 focus:border-emerald-500 focus:outline-none"
              >
                <option value="auto">
                  {enabledKeys.length === 0
                    ? 'Pollinations Free (0 Keys)'
                    : `Auto-Fallback (${enabledKeys.length} ${enabledKeys.length === 1 ? 'key' : 'keys'} + Free)`}
                </option>
                {enabledKeys.map((k, idx) => (
                  <option key={k.id} value={k.id}>
                    #{idx + 1} {k.label} · {k.model}
                  </option>
                ))}
                <option value={KEYLESS_POLLINATIONS_ID}>Pollinations AI · Free (No Key)</option>
              </select>

              {targetKey && modelChoices && modelChoices.length > 1 ? (
                <select
                  aria-label={`Model selector for ${targetKey.label}`}
                  value={targetKey.model}
                  onChange={(e) => {
                    onSwitchKeyModel(targetKey.id, e.target.value);
                    maybeAutoHide();
                  }}
                  className="min-h-[38px] w-full truncate rounded-lg border border-emerald-500/35 bg-zinc-900 px-2.5 font-mono text-[11.5px] text-emerald-300 focus:border-emerald-500 focus:outline-none"
                >
                  {!modelChoices.includes(targetKey.model) && (
                    <option value={targetKey.model}>{targetKey.model}</option>
                  )}
                  {modelChoices.map((m) => (
                    <option key={m} value={m}>
                      {m.endsWith(':free') ? `★ ${m}` : m}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="flex min-h-[38px] items-center rounded-lg border border-zinc-800/70 bg-zinc-900/50 px-2.5 font-mono text-[11px] text-zinc-400">
                  {targetKey ? `Active: ${targetKey.model}` : 'Auto Quality Router Active'}
                </div>
              )}
            </div>

            <StickyModelLockBar
              category="text"
              lock={lockedTextModel}
              apiKeys={keys}
              onLockModel={(opt) => {
                onLockTextModel(opt);
                maybeAutoHide();
              }}
              onUnlockModel={() => {
                onUnlockTextModel();
                maybeAutoHide();
              }}
              compact
            />
          </div>

          {/* 3. Feature Toggles & Studio Tools (Tools On/Off, Web, Memory, Skills, SEO, History) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
              Capabilities &amp; Studio Tools
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isNormalChat || isMp4DirectorMode}
                onClick={() => {
                  onToggleTools(!enableTools);
                  maybeAutoHide();
                }}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  isNormalChat || isMp4DirectorMode
                    ? 'cursor-not-allowed border-zinc-800/80 bg-zinc-900/40 text-zinc-500'
                    : enableTools && !webSearchEnabled
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                }`}
                title={
                  isNormalChat
                    ? 'Workspace file tools are automatically disabled in Normal Chat mode'
                    : isMp4DirectorMode
                      ? 'Workspace file tools are disabled in MP4 Studio Director mode'
                      : 'Toggle workspace file tools (read_file, edit_file, write_file)'
                }
              >
                <Wrench className="h-3.5 w-3.5" />
                <span>
                  {isNormalChat
                    ? 'Tools: Off (Normal Chat)'
                    : isMp4DirectorMode
                      ? 'Tools: Off (MP4 Director)'
                      : `Tools: ${enableTools ? 'On' : 'Off'}`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onToggleWebSearch(!webSearchEnabled);
                  maybeAutoHide();
                }}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  webSearchEnabled
                    ? 'border-sky-500/55 bg-sky-500/15 text-sky-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <Search className="h-3.5 w-3.5" />
                <span>Web: {webSearchEnabled ? 'On' : 'Off'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenMemory();
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 hover:border-emerald-500/40 hover:bg-zinc-800 whitespace-nowrap"
              >
                <Brain className="h-3.5 w-3.5 text-emerald-400" />
                <span>Memory</span>
                {activeMemoriesCount > 0 && (
                  <span className="font-mono text-[11px] tabular-nums text-emerald-400">
                    {activeMemoriesCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSkills();
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 hover:border-emerald-500/40 hover:bg-zinc-800 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                <span>Skills</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSeoModal();
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 hover:border-emerald-500/40 hover:bg-zinc-800 whitespace-nowrap"
              >
                <Globe className="h-3.5 w-3.5 text-emerald-400" />
                <span>SEO</span>
              </button>

              {onOpenUserGuide && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenUserGuide();
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20 whitespace-nowrap"
                >
                  <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
                  <span>User Guide</span>
                </button>
              )}

              {canSplitPreview && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleDesktopSplitPreview();
                    maybeAutoHide();
                  }}
                  className={`hidden min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap lg:inline-flex ${
                    desktopSplitPreview
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  <PanelRight className="h-3.5 w-3.5" />
                  <span>{desktopSplitPreview ? 'Hide Split' : 'Split Preview'}</span>
                </button>
              )}

              {hasMessages && (
                <button
                  type="button"
                  onClick={() => {
                    onClearChat();
                    maybeAutoHide();
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-950/30 px-2.5 text-xs font-medium text-rose-300 hover:bg-rose-950/60 whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear Chat</span>
                </button>
              )}

              <PWAInstallButton variant="mobile-header" />
            </div>
          </div>

          {/* 3.5 Browser-Native MP4 Studio Auto-Flow Controls */}
          {autoFlowPrefs && onChangeAutoFlowPrefs && (
            <div className="space-y-2.5 rounded-xl border border-zinc-800/90 bg-zinc-950/80 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Zap className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-[11px] font-semibold tracking-wider text-zinc-200 uppercase">
                    MP4 Studio Auto-Flow
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  <Sparkles className="h-3 w-3" />
                  <span>100% Browser-Native</span>
                </span>
              </div>

              <p className="text-[11px] leading-relaxed text-zinc-400">
                Runs <strong className="text-zinc-200">exclusively</strong> in{' '}
                <strong className="text-amber-300">🎬 MP4 Studio Director</strong> mode — preserves
                your active Brand Preset, selects matching 6-mood BGM, and loads right into MP4
                Studio.
              </p>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() =>
                    onChangeAutoFlowPrefs({
                      ...autoFlowPrefs,
                      autoPopulateStudio: !autoFlowPrefs.autoPopulateStudio,
                    })
                  }
                  className={`flex min-h-[42px] items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    autoFlowPrefs.autoPopulateStudio
                      ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-100'
                      : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700'
                  }`}
                  title="Automatically stage generated storyboard, Brand Preset & BGM into MP4 Studio"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">Auto-Populate MP4 Studio</div>
                    <div className="truncate text-[10px] text-zinc-400">
                      Stage storyboard &amp; BGM
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      autoFlowPrefs.autoPopulateStudio
                        ? 'bg-emerald-400 text-zinc-950'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {autoFlowPrefs.autoPopulateStudio ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onChangeAutoFlowPrefs({
                      ...autoFlowPrefs,
                      autoGenerateVoiceAndPreview: !autoFlowPrefs.autoGenerateVoiceAndPreview,
                    })
                  }
                  className={`flex min-h-[42px] items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    autoFlowPrefs.autoGenerateVoiceAndPreview
                      ? 'border-amber-500/55 bg-amber-500/15 text-amber-100'
                      : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700'
                  }`}
                  title="When applying a Chat Director card to MP4 Studio, automatically generate narration voiceover and sync preview"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">Auto-Generate Voice &amp; Preview</div>
                    <div className="truncate text-[10px] text-zinc-400">
                      Auto-TTS &amp; timeline sync
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      autoFlowPrefs.autoGenerateVoiceAndPreview
                        ? 'bg-amber-400 text-zinc-950'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {autoFlowPrefs.autoGenerateVoiceAndPreview ? 'ON' : 'SAFE OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onChangeAutoFlowPrefs({
                      ...autoFlowPrefs,
                      autoRenderInChat: !autoFlowPrefs.autoRenderInChat,
                    })
                  }
                  className={`flex min-h-[42px] items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    autoFlowPrefs.autoRenderInChat
                      ? 'border-sky-500/55 bg-sky-500/15 text-sky-100'
                      : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700'
                  }`}
                  title="Automatically render playable & downloadable MP4 directly inside Chat Director replies"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">Auto-Render MP4 in Chat</div>
                    <div className="truncate text-[10px] text-zinc-400">
                      Inline video + Download MP4
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      autoFlowPrefs.autoRenderInChat
                        ? 'bg-sky-400 text-zinc-950'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {autoFlowPrefs.autoRenderInChat ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    onSelectPreset('mp4_director');
                    maybeAutoHide();
                  }}
                  className={`inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[11.5px] font-semibold transition-colors sm:flex-none ${
                    isMp4DirectorMode
                      ? 'border-amber-500/55 bg-amber-500/20 text-amber-100'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <Clapperboard className="h-3.5 w-3.5 text-amber-300" />
                  <span>{isMp4DirectorMode ? 'MP4 Director Active' : 'Use MP4 Director'}</span>
                </button>
                {onOpenMp4Studio && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenMp4Studio();
                    }}
                    className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 text-[11.5px] font-semibold text-emerald-200 hover:bg-emerald-500/20 sm:flex-none"
                  >
                    <Video className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Open MP4 Studio</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 4. Pinned Prompts & Pinned Custom Skills */}
          <div className="space-y-2 border-t border-zinc-800/80 pt-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                <Pin className="h-3 w-3 text-emerald-400" />
                <span>Pinned Prompts{pinnedSkills.length > 0 ? ' & Skills' : ''}</span>
              </span>
              <button
                type="button"
                onClick={() => setAddingPrompt((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-300"
              >
                <Plus className="h-3 w-3" />
                <span>{addingPrompt ? 'Cancel' : 'Pin Prompt'}</span>
              </button>
            </div>

            {addingPrompt && (
              <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/90 p-2.5">
                <input
                  type="text"
                  value={newPromptLabel}
                  onChange={(e) => setNewPromptLabel(e.target.value)}
                  placeholder="Short label (e.g. Decision Matrix)"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={newPromptText}
                  onChange={(e) => setNewPromptText(e.target.value)}
                  placeholder="Prompt text to insert into chat..."
                  className="w-full resize-none rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveNewPinnedPrompt}
                    disabled={!newPromptLabel.trim() || !newPromptText.trim()}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-40"
                  >
                    Save Pinned Prompt
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {pinnedPrompts.map((item) => (
                <div
                  key={item.id}
                  className="inline-flex items-center rounded-lg border border-zinc-800 bg-zinc-900/80 text-xs text-zinc-200"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onUsePinnedPrompt(item.text);
                      maybeAutoHide();
                    }}
                    className="px-2.5 py-1.5 text-left font-medium hover:text-emerald-300"
                    title={item.text}
                  >
                    {item.label}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemovePinnedPrompt(item.id)}
                    aria-label={`Remove ${item.label}`}
                    className="border-l border-zinc-800 px-1.5 py-1.5 text-zinc-500 hover:text-rose-400"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>

            {pinnedSkills.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-zinc-500">Skills:</span>
                {pinnedSkills.map((skill) => {
                  const active = activeSkillId === skill.id;
                  return (
                    <button
                      key={skill.id}
                      type="button"
                      onClick={() => {
                        onSelectActiveSkill(active ? null : skill.id);
                        maybeAutoHide();
                      }}
                      className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700'
                      }`}
                      title={skill.roleTrigger}
                    >
                      <Sparkles className="h-3 w-3 shrink-0" />
                      <span>{skill.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
