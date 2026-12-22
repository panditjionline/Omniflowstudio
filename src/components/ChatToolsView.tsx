import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clapperboard,
  ClipboardCheck,
  ExternalLink,
  FileCode2,
  FileText,
  Film,
  KeyRound,
  Music,
  Paperclip,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Square,
  Volume2,
  Wand2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  ACCEPTED_FILE_INPUT,
  formatAttachmentSize,
  MAX_ATTACHMENTS_PER_MESSAGE,
  processSelectedFiles,
} from '../services/attachmentProcessor';
import {
  ApiKeyEntry,
  AssistantPresetId,
  ChatAttachment,
  ChatMessage,
  ConsoleEntry,
  FallbackEvent,
  Mp4DirectorAutoConfig,
  StudioTab,
  ToolCallTrace,
} from '../types/studio';
import { VideoToneId, VisualPresetId } from '../data/creatorPresets';
import { loadSavedBrandProfile, saveBrandProfile } from '../services/mp4DirectorService';
import { CodeBlock } from './CodeBlock';
import {
  DirectorPreProductionBrief,
  DirectorPreProductionChecklistCard,
} from './media/DirectorPreProductionChecklistCard';
import { InChatMp4RenderCard } from './media/InChatMp4RenderCard';
import { SavedCustomCharacterSelector } from './media/SavedCustomCharacterSelector';
import { TOOLKIT_PRESETS } from './StudioToolsDrawer';

interface Mp4DirectorSubCategory {
  id: string;
  title: string;
  subtitle: string;
  collaborativePrompt: string;
}

interface Mp4DirectorCategoryPrompt {
  presetId: VisualPresetId;
  tone: VideoToneId;
  category: string;
  badge: string;
  accentClass: string;
  tagline: string;
  prompt: string;
  subCategories: Mp4DirectorSubCategory[];
}

const MP4_DIRECTOR_CATEGORY_PROMPTS: Mp4DirectorCategoryPrompt[] = [
  {
    presetId: 'general_shorts',
    tone: 'engaging',
    category: 'General Shorts / Reels',
    badge: 'Universal',
    accentClass: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
    tagline: 'Daily habits, life hacks, trending explainers & quick tips',
    prompt:
      'Daily life ke 3 aise smart habits jo har insaan ki productivity badha sakte hain — 45s crisp Hindi reel banao',
    subCategories: [
      {
        id: 'daily_habits',
        title: 'Smart Daily Habits & Productivity',
        subtitle: 'Morning routines, focus systems & time-saving micro-habits',
        collaborativePrompt:
          'Smart Daily Habits & Productivity par ek high-retention 45s reel plan karni hai. Pehle 3 strong hook angles suggest karo aur logical pros/cons ke saath best angle choose karne me madad karo.',
      },
      {
        id: 'life_hacks',
        title: 'Practical Life & Digital Hacks',
        subtitle: 'Phone, work & everyday shortcuts people actually save',
        collaborativePrompt:
          'Practical Life & Digital Hacks par ek crisp 45s short script plan karni hai. 3 fresh, verified everyday tips suggest karo jo log save aur share karein.',
      },
      {
        id: 'psychology_behavior',
        title: 'Everyday Psychology & Social Skills',
        subtitle: 'Communication, confidence & human behavior insights',
        collaborativePrompt:
          'Everyday Psychology & Social Skills par ek relatable 45s reel brainstorm karni hai. Ek fact-checked psychological insight aur punchy hook suggest karo.',
      },
      {
        id: 'health_lifestyle',
        title: 'Wellness, Sleep & Energy Routine',
        subtitle: 'Evidence-backed fitness, nutrition & sleep clarity',
        collaborativePrompt:
          'Evidence-backed Sleep & Energy Routine par ek 45s Hindi/Hinglish explainer script plan karni hai. Myth vs reality format me best angle suggest karo.',
      },
      {
        id: 'myth_vs_fact',
        title: 'Viral Myths vs Real Facts',
        subtitle: 'Sharp fact-checks on common everyday beliefs',
        collaborativePrompt:
          'Viral Myths vs Real Facts par ek sharp 45s fact-check reel plan karni hai. 3 high-curiosity everyday myths aur unke logical facts suggest karo.',
      },
    ],
  },
  {
    presetId: 'educational',
    tone: 'educational',
    category: 'Educational / Explainer',
    badge: 'Clarity',
    accentClass: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
    tagline: 'Science, AI/Tech, history, exams & visual step-by-step breakdowns',
    prompt:
      'AI aur Quantum Computing kaise kaam karta hai? Aasan Hindi me visual diagrams ke saath 1 min explainer reel banao',
    subCategories: [
      {
        id: 'ai_tech_explained',
        title: 'AI, Tech & How Things Work',
        subtitle: 'Simple analogies for complex technology & tools',
        collaborativePrompt:
          'AI & Tech Explainer par ek 60s visual breakdown plan karna hai. Kaunsa trending tech concept aasan analogy ke saath sabse engaging rahega? 3 options aur hook structure suggest karo.',
      },
      {
        id: 'science_space',
        title: 'Science, Space & Nature Mysteries',
        subtitle: 'Accurate physics, biology & universe explainers',
        collaborativePrompt:
          'Science & Space Mysteries par ek fact-checked 60s explainer script brainstorm karni hai. 3 fascinating scientific topics suggest karo jinhe visual diagrams se samjhaya ja sake.',
      },
      {
        id: 'study_exam_smart',
        title: 'Study Techniques & Memory Science',
        subtitle: 'Active recall, focus & exam strategy frameworks',
        collaborativePrompt:
          'Study Techniques & Memory Science par ek 45s student-friendly explainer plan karna hai. Proven cognitive methods par 3 strong angles suggest karo.',
      },
      {
        id: 'history_geopolitics',
        title: 'History & World Turning Points',
        subtitle: 'Crisp cause-and-effect historical stories',
        collaborativePrompt:
          'History & World Turning Points par ek 60s documentary-style explainer plan karna hai. 3 gripping historical turning points suggest karo with clear cause-and-effect.',
      },
      {
        id: 'career_skills',
        title: 'Career Skills & Digital Roadmap',
        subtitle: 'Step-by-step skill guides for students & professionals',
        collaborativePrompt:
          'Career Skills & Modern Roadmap par ek practical 60s explainer script discuss karni hai. Realistic steps aur common mistakes ke saath best angle suggest karo.',
      },
    ],
  },
  {
    presetId: 'storytelling',
    tone: 'storytelling',
    category: 'Stories & Narratives',
    badge: 'Cinematic',
    accentClass: 'border-violet-500/35 bg-violet-500/10 text-violet-300',
    tagline: 'Moral tales, character arcs, suspense twists & human journeys',
    prompt:
      'Ek hi samay janme do doston ki kahani jisme ek ne kismat ko kosa aur dusre ne mehnat se taqdeer badal di — 50s Hindi story reel banao',
    subCategories: [
      {
        id: 'moral_parable',
        title: 'Modern Moral & Life Parables',
        subtitle: 'Two-character dialogues with an unforgettable twist',
        collaborativePrompt:
          'Ek original Modern Moral Story (50s–60s) brainstorm karni hai jisme 2 relatable characters aur strong ending lesson ho. 3 story premises aur visual scene flow suggest karo.',
      },
      {
        id: 'real_biographies',
        title: 'Underdog Comeback Stories',
        subtitle: 'Real grit, setbacks & breakthrough turning points',
        collaborativePrompt:
          'Ek Underdog Comeback Story (60s) plan karni hai jo authentic struggle aur turning point dikhaye. 3 powerful narrative arcs suggest karo.',
      },
      {
        id: 'suspense_twist',
        title: 'Short Suspense & Plot-Twist Tales',
        subtitle: 'High-retention mystery hooks with crisp payoffs',
        collaborativePrompt:
          'Ek 45s Short Suspense & Plot-Twist story brainstorm karni hai jisme first 3 seconds me strong mystery hook ho. 3 original concepts suggest karo.',
      },
      {
        id: 'folklore_wisdom',
        title: 'Timeless Folklore & Cultural Tales',
        subtitle: 'Classic wisdom reimagined with 2.5D animated scenes',
        collaborativePrompt:
          'Timeless Folklore & Cultural Wisdom par ek 60s animated storytelling script plan karni hai. 3 visual-rich tales aur unka modern takeaway suggest karo.',
      },
      {
        id: 'kids_family_fable',
        title: 'Family & Kids Animated Fables',
        subtitle: 'Warm, expressive character stories with clear values',
        collaborativePrompt:
          'Kids & Family Animated Fable (45s–60s) ke liye ek warm, visual 2-character story plan karni hai. 3 original story ideas suggest karo.',
      },
    ],
  },
  {
    presetId: 'finance_facts',
    tone: 'facts_crisp',
    category: 'Finance & Facts',
    badge: 'Data',
    accentClass: 'border-teal-500/35 bg-teal-500/10 text-teal-300',
    tagline: 'Personal finance, compounding math, business case studies & facts',
    prompt:
      'SIP aur Compounding ki taqat: ₹5,000 mahine se crorepati banne ka asli ganit — 45s Finance & Facts Hindi reel banao',
    subCategories: [
      {
        id: 'compounding_sip',
        title: 'SIP, Compounding & Wealth Math',
        subtitle: 'Accurate numbers, realistic returns & inflation clarity',
        collaborativePrompt:
          'SIP, Compounding & Wealth Math par ek fact-checked 45s–60s explainer plan karna hai. Realistic assumptions (return rate, inflation, risk) ke saath 3 strong angles suggest karo.',
      },
      {
        id: 'salary_budgeting',
        title: 'Salary Planning & Smart Budgeting',
        subtitle: 'Emergency funds, 50/30/20 & avoiding debt traps',
        collaborativePrompt:
          'Salary Planning & Smart Budgeting par ek practical 45s finance script brainstorm karni hai. Middle-class earners ke liye 3 actionable angles suggest karo.',
      },
      {
        id: 'business_case_study',
        title: 'Business Models & Brand Case Studies',
        subtitle: 'How companies win, price products & scale',
        collaborativePrompt:
          'Business Models & Brand Case Study par ek 60s data-backed reel plan karni hai. 3 sharp business breakdowns aur unke core unit-economics suggest karo.',
      },
      {
        id: 'tax_investing_basics',
        title: 'Investing Basics & Common Mistakes',
        subtitle: 'Risk vs reward, diversification & beginner clarity',
        collaborativePrompt:
          'Beginner Investing Mistakes par ek balanced, logical 45s finance reel plan karni hai. Pros/cons aur realistic risk clarity ke saath 3 script ideas suggest karo.',
      },
      {
        id: 'surprising_data_facts',
        title: 'Surprising Economy & World Data',
        subtitle: 'Verified charts, global comparisons & economic facts',
        collaborativePrompt:
          'Surprising Economy & World Data Facts par ek 45s visual chart reel brainstorm karni hai. 3 verified, counter-intuitive data stories suggest karo.',
      },
    ],
  },
  {
    presetId: 'motivation',
    tone: 'motivational',
    category: 'Motivation & Mindset',
    badge: 'High-Impact',
    accentClass: 'border-rose-500/35 bg-rose-500/10 text-rose-300',
    tagline: 'Discipline, resilience, clarity under pressure & grounded mindset',
    prompt:
      'Jab har rasta band dikhe aur himmat tootne lage, tab ye ek niyam yaad rakhna — 40s high-impact Hindi motivation reel banao',
    subCategories: [
      {
        id: 'discipline_systems',
        title: 'Discipline Over Motivation',
        subtitle: 'Beating procrastination with grounded daily systems',
        collaborativePrompt:
          'Discipline Over Motivation par ek grounded, zero-cliche 45s mindset reel plan karni hai. 3 strong hooks aur practical action framework suggest karo.',
      },
      {
        id: 'handling_failure',
        title: 'Overcoming Setbacks & Self-Doubt',
        subtitle: 'Calm resilience when plans fail or progress feels slow',
        collaborativePrompt:
          'Overcoming Setbacks & Self-Doubt par ek empathetic, high-impact 45s reel brainstorm karni hai. 3 emotionally resonant angles suggest karo.',
      },
      {
        id: 'deep_focus_clarity',
        title: 'Silence, Focus & Distraction Detox',
        subtitle: 'Reclaiming attention in a noisy scrolling world',
        collaborativePrompt:
          'Focus & Distraction Detox par ek crisp 45s mindset script plan karni hai. Hook, relatable problem aur practical takeaway ke 3 angles suggest karo.',
      },
      {
        id: 'quiet_confidence',
        title: 'Boundaries, Respect & Self-Worth',
        subtitle: 'Mature communication, composure & inner strength',
        collaborativePrompt:
          'Boundaries & Quiet Confidence par ek mature, logical 45s reel brainstorm karni hai. 3 grounded perspective shifts suggest karo.',
      },
      {
        id: 'long_game_patience',
        title: 'Playing the Long Game & Consistency',
        subtitle: 'Why silent compounding beats overnight hype',
        collaborativePrompt:
          'Consistency & Playing the Long Game par ek 45s–60s visual motivation script plan karni hai. 3 sharp storytelling angles suggest karo.',
      },
    ],
  },
  {
    presetId: 'vedic_astrology',
    tone: 'calm_spiritual',
    category: 'Vedic / Astrology',
    badge: 'Traditional',
    accentClass: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
    tagline: 'Planetary transits, single-house kundali analysis, remedies & vastu',
    prompt:
      'Shani sade sati aur Kundli ke 10ve bhav ke prabhav par 1 min ki authentic Hindi Jyotish reel banao',
    subCategories: [
      {
        id: 'planetary_transits',
        title: 'Planetary Transits & Effects',
        subtitle: 'Shani, Guru, Rahu-Ketu & Surya gochar impact with nuance',
        collaborativePrompt:
          'Planetary Transits & Effects (Gochar) par ek authentic 45s–60s Vedic reel plan karni hai. Fear-mongering ke bina balanced astrological logic ke saath 3 strong transit angles suggest karo.',
      },
      {
        id: 'kundali_yogas_house',
        title: 'Kundali Yogas & Single-House Analysis',
        subtitle: 'Accurate single-house graha placement, Digbala & real yogas',
        collaborativePrompt:
          'Kundali Yogas & Single-House Analysis par ek accurate 60s Vedic explainer plan karna hai (strictly ek graha ek hi bhav me, authentic shastra logic). 3 high-interest house/yoga topics suggest karo.',
      },
      {
        id: 'authentic_remedies',
        title: 'Authentic Vedic Remedies & Lifestyle',
        subtitle: 'Practical karma, mantra, daan & disciplined habits',
        collaborativePrompt:
          'Authentic Vedic Remedies & Lifestyle par ek calm, practical 45s–60s script brainstorm karni hai. Simple, verifiable daily remedies aur unke logical reasoning par 3 angles suggest karo.',
      },
      {
        id: 'vastu_daily_habits',
        title: 'Vastu & Daily Habits',
        subtitle: 'Home energy, directions, light & mindful routines',
        collaborativePrompt:
          'Vastu & Daily Habits par ek practical 45s explainer plan karna hai jo modern homes me easily apply ho sake. 3 sensible, non-superstitious Vastu angles suggest karo.',
      },
      {
        id: 'myth_busting_spiritual',
        title: 'Myth-Busting & Spiritual Science',
        subtitle: 'Clarifying common astrology fears with calm logic',
        collaborativePrompt:
          'Myth-Busting & Spiritual Science par ek sharp, empathetic 45s–60s Vedic reel brainstorm karni hai (jaise Manglik ya Shani darr ka asli sach). 3 high-retention myth-busting angles suggest karo.',
      },
    ],
  },
  {
    presetId: 'custom_topic',
    tone: 'engaging',
    category: 'Custom Video Style',
    badge: 'Flexible',
    accentClass: 'border-indigo-500/35 bg-indigo-500/10 text-indigo-300',
    tagline: 'Products, promos, podcasts, documentaries & custom niches',
    prompt:
      'Kisi bhi naye topic ya product ke liye clean modern visuals aur crisp Hindi voiceover ke saath 45s custom video banao',
    subCategories: [
      {
        id: 'product_launch',
        title: 'Product / App Promo & Demo',
        subtitle: 'Problem -> Demo -> Clear CTA conversion reel',
        collaborativePrompt:
          'Product ya App Promo ke liye ek crisp 30s–45s video plan karni hai. Pehle mujhse product ka core benefit aur target audience poochkar best hook & shot flow design karo.',
      },
      {
        id: 'brand_story',
        title: 'Founder / Brand Origin Story',
        subtitle: 'Authentic mission, behind-the-scenes & trust building',
        collaborativePrompt:
          'Founder ya Brand Origin Story (45s–60s) brainstorm karni hai. Audience trust build karne ke liye 3 narrative structures suggest karo.',
      },
      {
        id: 'news_commentary',
        title: 'Trending News & Deep Analysis',
        subtitle: 'Balanced breakdown: what happened, why it matters & what next',
        collaborativePrompt:
          'Trending News & Deep Analysis par ek balanced 60s commentary script plan karni hai. Clear 3-part breakdown framework suggest karo aur mera topic poocho.',
      },
      {
        id: 'podcast_clip_visual',
        title: 'Podcast / Monologue Visual Essay',
        subtitle: 'Turn a spoken idea or transcript into 2.5D animated shots',
        collaborativePrompt:
          'Mere paas ek spoken idea / monologue hai jise 2.5D visual essay banana hai. Pacing, duration (30s/45s/60s+) aur visual shot style decide karne me madad karo.',
      },
      {
        id: 'tutorial_howto',
        title: 'Step-by-Step How-To Guide',
        subtitle: 'Actionable 3-step or 5-step checklist explainer',
        collaborativePrompt:
          'Step-by-Step How-To Guide (45s–60s) banana hai. High-retention checklist format aur clear visual callouts ke saath script plan karne me madad karo.',
      },
    ],
  },
];

export interface ChatMessageRoutedMedia {
  voiceoverBlob?: Blob | null;
  bgmBlob?: Blob | null;
  globalBackdropUrl?: string | null;
}

interface ChatToolsViewProps {
  messages: ChatMessage[];
  keys: ApiKeyEntry[];
  activePreset: AssistantPresetId;
  autoMemoryNotice: { id: string; content: string } | null;
  onUndoAutoMemory: (id: string) => void;
  onDismissAutoMemory: () => void;
  onSaveToMemory: (text: string) => void;
  isGenerating: boolean;
  progressText: string;
  isEnhancing: boolean;
  webSearchEnabled: boolean;
  consoleErrors: ConsoleEntry[];
  injectedPrompt?: { text: string; nonce: number } | null;
  onSendMessage: (text: string, attachments?: ChatAttachment[]) => void;
  onStopGeneration: () => void;
  onEnhancePrompt: (
    rawText: string,
  ) => Promise<{ enhanced: string; usedLabel: string; latencyMs: number } | null>;
  onFixErrorsWithAi: () => void;
  onSaveSnippetToWorkspace: (filename: string, code: string) => void;
  onSendToVoiceStudio: (scriptText: string) => void;
  onSendToMp4Studio?: (scriptText: string) => void;
  onApplyMp4DirectorConfig?: (config: Mp4DirectorAutoConfig, messageId?: string) => void;
  chatMediaByMessageId?: Record<string, ChatMessageRoutedMedia>;
  autoGenerateVoiceAndPreview?: boolean;
  onNavigateTab: (tab: StudioTab) => void;
}

interface ParsedSegment {
  type: 'text' | 'code';
  content: string;
  language?: string;
}

function parseMarkdownCodeBlocks(content: string): ParsedSegment[] {
  const segments: ParsedSegment[] = [];
  const regex = /```([a-zA-Z0-9_.-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      const textChunk = content.slice(lastIndex, match.index).trim();
      if (textChunk) segments.push({ type: 'text', content: textChunk });
    }
    segments.push({
      type: 'code',
      language: match[1] || 'text',
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < content.length) {
    const tail = content.slice(lastIndex).trim();
    if (tail) segments.push({ type: 'text', content: tail });
  }

  return segments.length > 0 ? segments : [{ type: 'text', content }];
}

function ToolTraceList({ traces }: { traces: ToolCallTrace[] }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <div className="mb-3 space-y-1.5 border-b border-zinc-800/80 pb-3">
      {traces.map((trace) => {
        const isOpen = expandedId === trace.id;
        const targetPath = typeof trace.args.path === 'string' ? trace.args.path : '';
        return (
          <div key={trace.id} className="rounded-lg border border-zinc-800 bg-zinc-950/70">
            <button
              type="button"
              onClick={() => setExpandedId(isOpen ? null : trace.id)}
              className="flex min-h-[40px] w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors hover:bg-zinc-900"
            >
              <div className="flex min-w-0 items-center gap-2">
                {isOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                )}
                <span className="font-mono font-medium text-zinc-200">{trace.name}</span>
                {targetPath && (
                  <span className="truncate font-mono text-zinc-400">{targetPath}</span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2 font-mono tabular-nums">
                <span className={trace.ok ? 'text-emerald-400' : 'text-rose-400'}>
                  {trace.ok ? 'OK' : 'Failed'}
                </span>
                <span aria-hidden="true" className="text-zinc-600">
                  ·
                </span>
                <span className="text-zinc-500">{trace.durationMs}ms</span>
              </div>
            </button>

            {isOpen && (
              <div className="border-t border-zinc-800/80 p-3 font-mono text-[11.5px] text-zinc-400">
                <div className="mb-2 overflow-x-auto">
                  <span className="text-zinc-500">Args: </span>
                  <span className="text-zinc-300">
                    {JSON.stringify(
                      trace.name === 'write_file'
                        ? { path: trace.args.path, bytes: String(trace.args.content || '').length }
                        : trace.args,
                    )}
                  </span>
                </div>
                <pre className="max-h-40 overflow-auto rounded bg-zinc-900/90 p-2 text-zinc-300">
                  {trace.result}
                </pre>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function FallbackRoutingLogs({ fallbacks }: { fallbacks: FallbackEvent[] }) {
  const [expanded, setExpanded] = useState(false);
  const count = fallbacks.length;
  const retryLabel = count === 1 ? '1 retry' : `${count} retries`;

  return (
    <div className="mb-2.5">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-amber-500/20 bg-zinc-900/75 px-2.5 py-1 text-xs text-zinc-400 transition-colors hover:border-amber-500/35 hover:text-amber-200/90"
      >
        <Zap className="h-3 w-3 shrink-0 text-amber-400/80" />
        <span className="truncate text-amber-200/80">Auto-routed ({retryLabel})</span>
        <span aria-hidden="true" className="text-zinc-600">
          •
        </span>
        <span className="shrink-0 font-medium text-zinc-400">
          {expanded ? 'Hide logs' : 'Show logs'}
        </span>
        {expanded ? (
          <ChevronUp className="h-3 w-3 shrink-0 text-zinc-500" />
        ) : (
          <ChevronDown className="h-3 w-3 shrink-0 text-zinc-500" />
        )}
      </button>

      {expanded && (
        <div className="mt-1.5 space-y-1 rounded-lg border border-amber-500/20 bg-amber-950/15 px-3 py-2 text-xs text-amber-200/90">
          {fallbacks.map((fb, idx) => (
            <div key={idx} className="break-words leading-relaxed">
              Auto-fallback: <span className="font-mono">{fb.fromLabel}</span> ({fb.reason})
              {' -> '}
              <span className="font-mono text-emerald-300">{fb.toLabel}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ChatToolsView({
  messages,
  keys,
  activePreset,
  autoMemoryNotice,
  onUndoAutoMemory,
  onDismissAutoMemory,
  onSaveToMemory,
  isGenerating,
  progressText,
  isEnhancing,
  webSearchEnabled,
  consoleErrors,
  injectedPrompt,
  onSendMessage,
  onStopGeneration,
  onEnhancePrompt,
  onFixErrorsWithAi,
  onSaveSnippetToWorkspace,
  onSendToVoiceStudio,
  onSendToMp4Studio,
  onApplyMp4DirectorConfig,
  chatMediaByMessageId,
  onNavigateTab,
}: ChatToolsViewProps) {
  const [input, setInput] = useState('');
  const [stagedAttachments, setStagedAttachments] = useState<ChatAttachment[]>([]);
  const [attachmentWarnings, setAttachmentWarnings] = useState<string[]>([]);
  const [processingFiles, setProcessingFiles] = useState(false);
  const [previousRawPrompt, setPreviousRawPrompt] = useState<string | null>(null);
  const [enhancerNote, setEnhancerNote] = useState<string | null>(null);
  const [savedMemMsgId, setSavedMemMsgId] = useState<string | null>(null);
  const [selectedPresetHint, setSelectedPresetHint] = useState<string | null>(null);
  const [expandedCategoryId, setExpandedCategoryId] = useState<VisualPresetId | null>(null);
  const [customTopicDraft, setCustomTopicDraft] = useState('');
  const [activeChecklistDraft, setActiveChecklistDraft] = useState<{
    initialTopic: string;
    categoryLabel?: string;
    subCategoryLabel?: string;
  } | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const expandedCategory =
    MP4_DIRECTOR_CATEGORY_PROMPTS.find((c) => c.presetId === expandedCategoryId) || null;

  const applyDirectorCategoryPreset = (item: Mp4DirectorCategoryPrompt) => {
    const currentBrand = loadSavedBrandProfile();
    saveBrandProfile({
      ...currentBrand,
      visualPreset: item.presetId,
      tone: item.tone,
    });
    setSelectedPresetHint(item.category);
  };

  const handleOpenDirectorCategory = (item: Mp4DirectorCategoryPrompt) => {
    applyDirectorCategoryPreset(item);
    setExpandedCategoryId(item.presetId);
    setActiveChecklistDraft(null);
    setCustomTopicDraft('');
  };

  const handlePickDirectorSubCategory = (
    category: Mp4DirectorCategoryPrompt,
    sub: Mp4DirectorSubCategory,
  ) => {
    applyDirectorCategoryPreset(category);
    setSelectedPresetHint(`${category.category} · ${sub.title}`);
    setActiveChecklistDraft({
      initialTopic: `${sub.title} — ${sub.subtitle}`,
      categoryLabel: category.category,
      subCategoryLabel: sub.title,
    });
  };

  const handleUseDirectorDefaultSample = (category: Mp4DirectorCategoryPrompt) => {
    applyDirectorCategoryPreset(category);
    setActiveChecklistDraft(null);
    setInput(category.prompt);
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const handleSubmitCustomCategoryTopic = (category: Mp4DirectorCategoryPrompt) => {
    const clean = customTopicDraft.trim();
    applyDirectorCategoryPreset(category);
    setSelectedPresetHint(`${category.category} · Custom Topic`);
    setActiveChecklistDraft({
      initialTopic: clean || `${category.category} custom topic`,
      categoryLabel: category.category,
      subCategoryLabel: 'Custom Topic',
    });
    setCustomTopicDraft('');
  };

  const handleConfirmDirectorChecklist = (
    _brief: DirectorPreProductionBrief,
    promptText: string,
  ) => {
    setActiveChecklistDraft(null);
    setExpandedCategoryId(null);
    if (!isGenerating && enabledKeys.length > 0) {
      onSendMessage(promptText);
    } else {
      setInput(promptText);
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    }
  };

  const enabledKeys = keys.filter((k) => k.enabled && k.apiKey.trim().length > 0);
  const currentPresetMeta =
    TOOLKIT_PRESETS.find((p) => p.id === activePreset) || TOOLKIT_PRESETS[0];

  useEffect(() => {
    if (injectedPrompt?.text) {
      setInput(injectedPrompt.text);
    }
  }, [injectedPrompt]);

  // Auto-expand chat textarea smoothly up to ~4 lines on mobile (104px) / 6 lines on desktop (144px)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxPx = window.innerWidth < 640 ? 104 : 144;
    const nextHeight = Math.min(el.scrollHeight, maxPx);
    el.style.height = `${Math.max(36, nextHeight)}px`;
  }, [input]);

  const handleBookmarkMessage = (msgId: string, content: string) => {
    onSaveToMemory(content);
    setSavedMemMsgId(msgId);
    window.setTimeout(() => {
      setSavedMemMsgId((curr) => (curr === msgId ? null : curr));
    }, 1800);
  };

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isGenerating, progressText]);

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setProcessingFiles(true);
    setAttachmentWarnings([]);
    try {
      const { attachments, warnings } = await processSelectedFiles(
        fileList,
        stagedAttachments.length,
      );
      if (attachments.length > 0) {
        setStagedAttachments((prev) => [...prev, ...attachments]);
      }
      if (warnings.length > 0) {
        setAttachmentWarnings(warnings);
      }
    } catch (err) {
      setAttachmentWarnings([
        err instanceof Error ? err.message : 'Could not process the selected file(s).',
      ]);
    } finally {
      setProcessingFiles(false);
      e.target.value = '';
    }
  };

  const handleRemoveStaged = (id: string) => {
    setStagedAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if ((!trimmed && stagedAttachments.length === 0) || isGenerating || processingFiles) return;
    const outgoingText = trimmed || 'Please analyze and audit the attached file(s).';
    const outgoingAttachments = stagedAttachments.length > 0 ? [...stagedAttachments] : undefined;
    setInput('');
    setStagedAttachments([]);
    setAttachmentWarnings([]);
    setPreviousRawPrompt(null);
    setEnhancerNote(null);
    onSendMessage(outgoingText, outgoingAttachments);
  };

  const handleWandEnhance = async () => {
    const trimmed = input.trim();
    if (!trimmed || isEnhancing || isGenerating) return;
    setEnhancerNote(null);
    const original = trimmed;
    const result = await onEnhancePrompt(trimmed);
    if (result) {
      setPreviousRawPrompt(original);
      setInput(result.enhanced);
      setEnhancerNote(`Enhanced via ${result.usedLabel} (${result.latencyMs}ms)`);
    }
  };

  const handleRevertEnhance = () => {
    if (previousRawPrompt !== null) {
      setInput(previousRawPrompt);
      setPreviousRawPrompt(null);
      setEnhancerNote(null);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Auto-Detected Memory Saved Notice */}
      {autoMemoryNotice && (
        <div className="flex items-center justify-between gap-2 border-b border-emerald-500/30 bg-emerald-950/25 px-4 py-2 text-xs text-emerald-200">
          <div className="flex min-w-0 items-center gap-2">
            <Brain className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span className="truncate">
              Memory saved: <strong className="font-medium text-emerald-100">{autoMemoryNotice.content}</strong>
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onUndoAutoMemory(autoMemoryNotice.id)}
              className="font-medium text-emerald-300 underline hover:text-emerald-100"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={onDismissAutoMemory}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-emerald-300 hover:bg-emerald-900/40"
              aria-label="Dismiss memory toast"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Preview Console Runtime Error Alert */}
      {consoleErrors.length > 0 && (
        <div className="flex items-center justify-between gap-3 border-b border-rose-500/30 bg-rose-950/30 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2 text-xs text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span className="truncate">
              {consoleErrors.length} preview runtime{' '}
              {consoleErrors.length === 1 ? 'error' : 'errors'}:{' '}
              <span className="font-mono text-rose-300">
                {consoleErrors[consoleErrors.length - 1].message}
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={onFixErrorsWithAi}
            disabled={isGenerating}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-rose-500 px-3 text-xs font-semibold text-zinc-950 transition-colors hover:bg-rose-400 disabled:opacity-50 whitespace-nowrap"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Fix Error with AI</span>
          </button>
        </div>
      )}

      {/* Message Stream */}
      <div className="flex-1 overflow-y-auto px-4 py-5">
        <div className="mx-auto max-w-3xl space-y-5">
          {enabledKeys.length === 0 && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 px-4 py-3">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-emerald-300">
                    Zero-Key Free Mode Active (Pollinations AI)
                  </p>
                  <p className="text-xs leading-relaxed text-zinc-400">
                    Chat, coding, prompt enhancer, scripts, and .mp4 storyboards work immediately
                    with 0 keys. Optionally add a free Gemini/Groq key for faster speed &amp; Video/PDF audit.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('keys')}
                  className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:border-emerald-500/50 hover:text-emerald-300 whitespace-nowrap"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Optional Keys</span>
                </button>
              </div>
            </div>
          )}

          {messages.length === 0 && (
            <div className="space-y-5 py-3">
              <div className="space-y-1.5">
                <h1 className="text-balance text-xl font-semibold tracking-tight text-zinc-100 sm:text-2xl">
                  {currentPresetMeta.label}
                </h1>
                <p className="max-w-2xl text-sm leading-relaxed text-zinc-400">
                  {activePreset === 'normal_chat'
                    ? 'Zero-code analytical mode. Ask any question for clear logical points and balanced pros/cons—no coding tools or workspace scans.'
                    : activePreset === 'mp4_director'
                      ? 'Browser-native MP4 Studio AI Director mode. Describe any video idea in Hindi, Hinglish, or English to auto-configure Storyboard JSON, matching 6-mood BGM, Tone, and Narration while preserving your Brand Preset—then tap Apply to MP4 Studio & Open.'
                      : '100% browser-native AI workspace. Open 🎛️ Tools above to switch modes, models, web search, memory, and pinned prompts.'}
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium text-zinc-500">
                    {activePreset === 'mp4_director'
                      ? expandedCategory
                        ? `Choose a sub-category angle or enter your own topic`
                        : 'Choose a category to explore angles, brainstorm & direct your script'
                      : 'Suggested prompts for this mode'}
                  </p>
                  {activePreset === 'mp4_director' && selectedPresetHint && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                      <Check className="h-3 w-3" />
                      <span>Theme Preset: {selectedPresetHint}</span>
                    </span>
                  )}
                </div>

                {activePreset === 'mp4_director' ? (
                  activeChecklistDraft ? (
                    <DirectorPreProductionChecklistCard
                      initialTopic={activeChecklistDraft.initialTopic}
                      categoryLabel={activeChecklistDraft.categoryLabel}
                      subCategoryLabel={activeChecklistDraft.subCategoryLabel}
                      onConfirmBrief={handleConfirmDirectorChecklist}
                      onCancel={() => setActiveChecklistDraft(null)}
                    />
                  ) : expandedCategory ? (
                    <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/65 p-3.5 sm:p-4">
                      {/* Header: Back + Active Category + Quick Default Sample shortcut */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/90 pb-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setExpandedCategoryId(null);
                              setActiveChecklistDraft(null);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-zinc-600 hover:text-white"
                          >
                            <ArrowLeft className="h-3 w-3" />
                            <span>All Categories</span>
                          </button>
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${expandedCategory.accentClass}`}
                          >
                            <span>{expandedCategory.category}</span>
                            <span className="opacity-70">· {expandedCategory.badge}</span>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleUseDirectorDefaultSample(expandedCategory)}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition-colors hover:bg-amber-500/20"
                        >
                          <Zap className="h-3 w-3" />
                          <span>Use Default Sample</span>
                        </button>
                      </div>

                      {/* 5 Rich Niche-Specific Sub-Category Cards */}
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {expandedCategory.subCategories.map((sub, idx) => (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => handlePickDirectorSubCategory(expandedCategory, sub)}
                            className="group flex flex-col justify-between gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/75 px-3 py-2.5 text-left transition-colors hover:border-emerald-500/50 hover:bg-zinc-900"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-semibold text-zinc-100 group-hover:text-emerald-200">
                                {idx + 1}. {sub.title}
                              </span>
                              <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-400" />
                            </div>
                            <span className="text-[11px] leading-relaxed text-zinc-400 group-hover:text-zinc-300">
                              {sub.subtitle}
                            </span>
                          </button>
                        ))}
                      </div>

                      {/* Option 6: Write My Own Custom Topic */}
                      <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/85 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-zinc-200">
                            {expandedCategory.subCategories.length + 1}. Write My Own Custom Topic
                          </span>
                          <span className="text-[10px] text-zinc-500">
                            Hindi · Hinglish · English
                          </span>
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <input
                            type="text"
                            value={customTopicDraft}
                            onChange={(e) => setCustomTopicDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSubmitCustomCategoryTopic(expandedCategory);
                              }
                            }}
                            placeholder={`Type any ${expandedCategory.category} topic or question...`}
                            className="min-h-[36px] flex-1 rounded-lg border border-zinc-700/80 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500/60"
                          />
                          <button
                            type="button"
                            onClick={() => handleSubmitCustomCategoryTopic(expandedCategory)}
                            className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-bold text-zinc-950 transition-colors hover:bg-emerald-400"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>Brainstorm with Director</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {MP4_DIRECTOR_CATEGORY_PROMPTS.map((item) => {
                        const isPicked = selectedPresetHint?.startsWith(item.category);
                        return (
                          <button
                            key={item.presetId}
                            type="button"
                            onClick={() => handleOpenDirectorCategory(item)}
                            className={`group flex flex-col justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                              isPicked
                                ? 'border-emerald-500/60 bg-emerald-500/10 text-zinc-100'
                                : 'border-zinc-800 bg-zinc-900/55 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${item.accentClass}`}
                              >
                                <span>{item.category}</span>
                                <span className="opacity-70">· {item.badge}</span>
                              </span>
                              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-400" />
                            </div>
                            <span className="text-xs leading-relaxed text-zinc-300 group-hover:text-zinc-100">
                              {item.tagline}
                            </span>
                            <span className="text-[10.5px] font-medium text-zinc-500 group-hover:text-emerald-300/90">
                              {item.subCategories.length} angles + custom topic →
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )
                ) : (
                  <div className="grid grid-cols-1 gap-2.5">
                    {currentPresetMeta.samplePrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => setInput(prompt)}
                        className="group flex min-h-[48px] items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 px-4 py-3 text-left text-sm text-zinc-300 transition-colors hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100"
                      >
                        <span>{prompt}</span>
                        <ArrowRight className="h-4 w-4 shrink-0 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-400" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            const segments = isUser ? null : parseMarkdownCodeBlocks(msg.content);

            return (
              <article
                key={msg.id}
                className={
                  isUser
                    ? 'ml-auto max-w-[90%] rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm leading-relaxed text-zinc-100 sm:max-w-[80%]'
                    : `rounded-2xl border px-4 py-3.5 text-sm leading-relaxed ${
                        msg.isError
                          ? 'border-rose-500/35 bg-rose-950/20 text-rose-200'
                          : 'border-zinc-800/80 bg-zinc-900/40 text-zinc-200'
                      }`
                }
              >
                {/* Answered-by provider/model header + Voiceover handoff */}
                {!isUser && !msg.isError && (
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500">
                      {msg.providerLabel && (
                        <span className="font-medium text-emerald-400">{msg.providerLabel}</span>
                      )}
                      {msg.modelUsed && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-zinc-400">{msg.modelUsed}</span>
                        </>
                      )}
                      {typeof msg.latencyMs === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{msg.latencyMs}ms</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleBookmarkMessage(msg.id, msg.content)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 text-xs font-medium text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-emerald-300 whitespace-nowrap"
                        title="Save message to Persistent Memory"
                      >
                        {savedMemMsgId === msg.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span className="text-emerald-400">Saved</span>
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Remember</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onSendToVoiceStudio(msg.content)}
                        className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2 text-xs font-medium text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-emerald-300 whitespace-nowrap"
                        title="Send text to Voice & Audio Studio"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        <span>Voiceover</span>
                      </button>

                      {onSendToMp4Studio &&
                        (activePreset === 'script_writer' ||
                          /"(?:scenes|shots)"\s*:\s*\[/i.test(msg.content)) &&
                        !msg.mp4DirectorConfig &&
                        !msg.renderBridgeConfig && (
                          <button
                            type="button"
                            onClick={() => onSendToMp4Studio(msg.content)}
                            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2 text-xs font-medium text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-sky-300 whitespace-nowrap"
                            title="Turn this script or JSON into a 2.5D video storyboard in MP4 Studio"
                          >
                            <Clapperboard className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">MP4 Studio</span>
                          </button>
                        )}
                    </div>
                  </div>
                )}

                {/* Auto-Fallback Routing Logs (Collapsed by default) */}
                {msg.fallbacks && msg.fallbacks.length > 0 && (
                  <FallbackRoutingLogs fallbacks={msg.fallbacks} />
                )}

                {msg.toolTraces && msg.toolTraces.length > 0 && (
                  <ToolTraceList traces={msg.toolTraces} />
                )}

                {isUser ? (
                  <div className="space-y-2">
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {msg.attachments.map((att) => (
                          <div
                            key={att.id}
                            className="flex max-w-full items-center gap-2 rounded-lg border border-zinc-700/80 bg-zinc-950/70 px-2.5 py-1.5 text-xs"
                          >
                            {att.kind === 'image' && att.previewUrl ? (
                              <img
                                src={att.previewUrl}
                                alt={att.name}
                                className="h-9 w-9 shrink-0 rounded object-cover"
                              />
                            ) : att.kind === 'audio' ? (
                              <Music className="h-4 w-4 shrink-0 text-amber-400" />
                            ) : att.kind === 'video' ? (
                              <Film className="h-4 w-4 shrink-0 text-emerald-400" />
                            ) : att.kind === 'pdf' ? (
                              <FileText className="h-4 w-4 shrink-0 text-amber-400" />
                            ) : att.fromZipName && att.kind === 'text' ? (
                              <Archive className="h-4 w-4 shrink-0 text-violet-400" />
                            ) : (
                              <FileCode2 className="h-4 w-4 shrink-0 text-sky-400" />
                            )}
                            <div className="min-w-0">
                              <div className="truncate font-mono text-[11.5px] text-zinc-200">
                                {att.name}
                              </div>
                              <div className="truncate font-mono text-[10.5px] tabular-nums text-zinc-500">
                                {att.fromZipName ? `ZIP · ${att.kind.toUpperCase()}` : att.kind.toUpperCase()} · {formatAttachmentSize(att.sizeBytes)}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleBookmarkMessage(msg.id, msg.content)}
                        className="inline-flex min-h-[28px] items-center gap-1 rounded px-1.5 text-[11px] text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-emerald-300"
                        title="Save to Persistent Memory"
                      >
                        {savedMemMsgId === msg.id ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" />
                            <span className="text-emerald-400">Saved</span>
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="h-3 w-3" />
                            <span>Save to Memory</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {segments?.map((seg, idx) =>
                      seg.type === 'code' ? (
                        <CodeBlock
                          key={idx}
                          code={seg.content}
                          language={seg.language}
                          onSaveToWorkspace={onSaveSnippetToWorkspace}
                        />
                      ) : (
                        <div key={idx} className="whitespace-pre-wrap break-words text-zinc-200">
                          {seg.content}
                        </div>
                      ),
                    )}

                    {/* Beginner 1-Tap Quick Topic Chips (shown when user hasn't picked a video topic yet) */}
                    {msg.quickTopicChips && msg.quickTopicChips.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {msg.quickTopicChips.map((chip) => (
                          <button
                            key={chip.label}
                            type="button"
                            disabled={isGenerating}
                            onClick={() => onSendMessage(chip.prompt)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-left text-xs font-medium text-amber-100 transition-colors hover:border-amber-400/60 hover:bg-amber-500/20 disabled:opacity-50"
                          >
                            <span>{chip.label}</span>
                            {chip.badge && (
                              <span className="rounded bg-zinc-900/90 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                                {chip.badge}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Dedicated MP4 Studio AI Director Summary + Direct In-Chat MP4 Auto-Render & Download Card */}
                    {(() => {
                      const directorCfg = msg.mp4DirectorConfig || msg.renderBridgeConfig;
                      if (!directorCfg) return null;
                      const routedMedia = chatMediaByMessageId?.[msg.id];
                      return (
                        <InChatMp4RenderCard
                          config={directorCfg}
                          keys={keys}
                          autoStartRender={Boolean(msg.autoRenderMp4InChat)}
                          routedVoiceoverBlob={routedMedia?.voiceoverBlob || null}
                          routedBgmBlob={routedMedia?.bgmBlob || null}
                          routedGlobalBackdropUrl={routedMedia?.globalBackdropUrl || null}
                          mediaRouteBadges={msg.mediaRouteBadges || []}
                          onApplyToMp4Studio={(cfg) => onApplyMp4DirectorConfig?.(cfg, msg.id)}
                        />
                      );
                    })()}

                    {/* Grounding & Live Web Search Source Citations */}
                    {msg.webSources && msg.webSources.length > 0 && (
                      <div className="mt-3 rounded-lg border border-sky-500/25 bg-sky-950/20 p-2.5">
                        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-sky-300">
                          <Search className="h-3 w-3" />
                          <span>Grounded Web Sources ({msg.webSources.length})</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.webSources.map((src, sIdx) => {
                            let host = src.url;
                            try {
                              host = new URL(src.url).hostname.replace(/^www\./, '');
                            } catch {
                              // keep raw url
                            }
                            return (
                              <a
                                key={`${src.url}-${sIdx}`}
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950/90 px-2.5 py-1 text-xs text-zinc-200 transition-colors hover:border-sky-500/50 hover:text-sky-200"
                                title={src.url}
                              >
                                <span className="font-mono text-[10px] text-sky-400">
                                  [{sIdx + 1}]
                                </span>
                                <span className="max-w-[190px] truncate font-medium">
                                  {src.title || host}
                                </span>
                                <span className="hidden text-[10.5px] text-zinc-500 sm:inline">
                                  {host}
                                </span>
                                <ExternalLink className="h-3 w-3 shrink-0 text-zinc-500" />
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}

          {isGenerating && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 px-4 py-3 text-xs text-zinc-300">
              <span className="font-mono text-emerald-400">Working: </span>
              <span>{progressText || 'Contacting active provider...'}</span>
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>
      </div>

      {/* Thumb-Friendly Composer with Multimodal Attachments (Zero-Overflow Mobile Row) */}
      <div className="w-full max-w-full overflow-hidden border-t border-zinc-800/90 bg-zinc-950 py-2.5 sm:px-4 sm:py-3">
        <div className="mx-auto w-full max-w-3xl space-y-2">
          {/* Attachment Validation Warnings */}
          {attachmentWarnings.length > 0 && (
            <div className="mx-2 flex items-start justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-950/25 px-3 py-2 text-xs text-amber-200 sm:mx-0">
              <div className="space-y-0.5">
                {attachmentWarnings.map((w, idx) => (
                  <p key={idx}>{w}</p>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setAttachmentWarnings([])}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-amber-300 hover:bg-amber-900/40"
                aria-label="Dismiss attachment warning"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Staged Attachment Preview Strip */}
          {stagedAttachments.length > 0 && (
            <div className="flex gap-2 overflow-x-auto px-2 pb-0.5 sm:px-0">
              {stagedAttachments.map((att) => (
                <div
                  key={att.id}
                  className="flex max-w-[230px] shrink-0 items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-1.5"
                >
                  {att.kind === 'image' && att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="h-9 w-9 shrink-0 rounded-md object-cover"
                    />
                  ) : att.kind === 'audio' ? (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-zinc-950 text-amber-400">
                      <Music className="h-4 w-4" />
                    </div>
                  ) : att.kind === 'video' ? (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-zinc-950 text-emerald-400">
                      <Film className="h-4 w-4" />
                    </div>
                  ) : att.kind === 'pdf' ? (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-zinc-950 text-amber-400">
                      <FileText className="h-4 w-4" />
                    </div>
                  ) : att.fromZipName && att.kind === 'text' ? (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-zinc-950 text-violet-400">
                      <Archive className="h-4 w-4" />
                    </div>
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-zinc-950 text-sky-400">
                      <FileCode2 className="h-4 w-4" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono text-[11.5px] text-zinc-200">
                      {att.name}
                    </div>
                    <div className="truncate font-mono text-[10.5px] tabular-nums text-zinc-500">
                      {att.fromZipName ? 'ZIP · ' : ''}
                      {formatAttachmentSize(att.sizeBytes)}
                      {att.compressedFromBytes
                        ? ` (from ${formatAttachmentSize(att.compressedFromBytes)})`
                        : att.rawFile
                          ? ' · Ready'
                          : ''}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveStaged(att.id)}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
                    title={`Remove ${att.name}`}
                    aria-label={`Remove ${att.name}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {(enhancerNote || previousRawPrompt !== null) && (
            <div className="flex items-center justify-between gap-2 px-2 text-xs text-zinc-400 sm:px-0">
              <span className="truncate text-emerald-400">{enhancerNote}</span>
              {previousRawPrompt !== null && (
                <button
                  type="button"
                  onClick={handleRevertEnhance}
                  className="inline-flex items-center gap-1 font-medium text-zinc-300 hover:text-zinc-100 whitespace-nowrap"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Undo enhance</span>
                </button>
              )}
            </div>
          )}

          {activePreset === 'mp4_director' && messages.length > 0 && activeChecklistDraft && (
            <div className="max-h-[58vh] overflow-y-auto px-2 sm:px-0">
              <DirectorPreProductionChecklistCard
                initialTopic={activeChecklistDraft.initialTopic}
                categoryLabel={activeChecklistDraft.categoryLabel}
                subCategoryLabel={activeChecklistDraft.subCategoryLabel}
                onConfirmBrief={handleConfirmDirectorChecklist}
                onCancel={() => setActiveChecklistDraft(null)}
              />
            </div>
          )}

          {activePreset === 'mp4_director' && !activeChecklistDraft && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 sm:px-0">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setActiveChecklistDraft({
                      initialTopic: input.trim(),
                      categoryLabel: selectedPresetHint || undefined,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  <span>Pre-Production Checklist (Duration · Voice · Brand Placement)</span>
                </button>
                <SavedCustomCharacterSelector compact />
              </div>
              <span className="text-[10px] text-zinc-500">
                4-point brief or click &quot;Use Smart Defaults&quot; inside
              </span>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_FILE_INPUT}
            onChange={handleFilesSelected}
            className="hidden"
          />

          <form
            onSubmit={handleSubmit}
            className="flex w-full max-w-full items-center gap-1.5 overflow-hidden px-2 sm:gap-2 sm:px-0"
          >
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={
                isGenerating ||
                processingFiles ||
                stagedAttachments.length >= MAX_ATTACHMENTS_PER_MESSAGE
              }
              className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-300 transition-colors hover:border-emerald-500/50 hover:bg-zinc-800 hover:text-emerald-300 disabled:cursor-not-allowed disabled:opacity-40 sm:h-10 sm:w-10"
              title="Attach 1 or multiple ZIP archives (.zip), Images, Audio (MP3/WAV/M4A), Videos (MP4/WebM), PDF, or Code/Text files"
              aria-label="Attach files"
            >
              <Paperclip className="h-4 w-4" />
              {stagedAttachments.length > 0 && (
                <span className="absolute top-0.5 right-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-emerald-500 px-0.5 font-mono text-[9px] font-bold tabular-nums text-zinc-950">
                  {stagedAttachments.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleWandEnhance}
              disabled={!input.trim() || isEnhancing || isGenerating}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-emerald-400 transition-colors hover:border-emerald-500/50 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40 sm:h-10 sm:w-10"
              title="Prompt Enhancer — upgrade brief idea using a fast free model"
              aria-label="Enhance prompt"
            >
              <Wand2 className={`h-4 w-4 ${isEnhancing ? 'animate-spin' : ''}`} />
            </button>

            <div className="flex min-w-0 flex-1 items-center">
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && window.innerWidth >= 768) {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
                placeholder={
                  processingFiles
                    ? 'Extracting ZIP & optimizing attachments...'
                    : isEnhancing
                      ? 'Upgrading prompt...'
                      : stagedAttachments.length > 0
                        ? 'Ask AI about your attached file(s)...'
                        : activePreset === 'normal_chat'
                          ? 'Ask any question logically...'
                          : webSearchEnabled
                            ? 'Ask anything (Web Search active)...'
                            : currentPresetMeta.placeholder
                }
                className="max-h-[104px] min-h-[36px] w-full min-w-0 flex-1 resize-none overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm leading-5 text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:max-h-36 sm:min-h-[40px] sm:px-3.5"
              />
            </div>

            {isGenerating ? (
              <button
                type="button"
                onClick={onStopGeneration}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500 p-2 text-zinc-950 transition-colors hover:bg-rose-400 sm:h-10 sm:w-10"
                title="Stop generation"
                aria-label="Stop generation"
              >
                <Square className="h-4 w-4 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={(!input.trim() && stagedAttachments.length === 0) || processingFiles}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 p-2 text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40 sm:h-10 sm:w-10"
                title="Send message"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
