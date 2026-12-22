import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  Film,
  Frame,
  Grid2x2,
  ImagePlus,
  KeyRound,
  LayoutTemplate,
  Move,
  RefreshCw,
  Sliders,
  Sparkles,
  Sticker,
  Trash2,
  Type,
} from 'lucide-react';
import { ChangeEvent, PointerEvent, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  generateImageWithFallback,
  IMAGE_ENGINE_OPTIONS,
  ImageGenStatusEvent,
  isCloudflareConfigured,
} from '../../services/imageService';
import { loadMediaEnginePrefs, saveMediaEnginePrefs } from '../../services/storage';
import { SelectableModelOption } from '../../services/modelRouter';
import {
  ApiKeyEntry,
  CloudflareConfig,
  ImageGenerationEngine,
  KeyHealthStatus,
  StickyModelLock,
  VideoApiKeyEntry,
} from '../../types/studio';
import { StickyModelLockBar } from '../StickyModelLockBar';
import { CharacterDnaStudioModal } from './CharacterDnaStudioModal';

interface CanvasImageEditorProps {
  apiKeys?: ApiKeyEntry[];
  videoApiKeys?: VideoApiKeyEntry[];
  cloudflareConfig?: CloudflareConfig;
  lockedImageModel?: StickyModelLock | null;
  onLockImageModel?: (option: SelectableModelOption) => void;
  onUnlockImageModel?: () => void;
  onSwitchKeyModel?: (keyId: string, model: string) => void;
  onChangeCloudflareModel?: (model: string) => void;
  onRecordCloudflareUsage?: () => void;
  onKeyHealthUpdate?: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  onSendImageToVideoStudio?: (imageUrl: string, title: string, prompt: string) => void;
  onNavigateKeys?: () => void;
}

type AspectKey = '9:16' | '16:9' | '1:1';
type TextPosition = 'top' | 'center' | 'bottom';
type BackdropStyle = 'none' | 'glass' | 'solid';
type FontFamilyId = 'noto' | 'rozha' | 'khand' | 'poppins' | 'jakarta';
type GradientFillId = 'solid' | 'gold' | 'emerald' | 'sunset' | 'cyber';
type TextLayerId = 'headline' | 'subheadline' | 'badge';
type AccordionKey = 'templates' | 'generator' | 'typography' | 'frames' | 'sticker' | 'filters';

interface TextLayer {
  id: TextLayerId;
  label: string;
  enabled: boolean;
  text: string;
  fontId: FontFamilyId;
  fontSize: number;
  color: string;
  gradient: GradientFillId;
  backdropStyle: BackdropStyle;
  strokeWidth: number;
  strokeColor: string;
  dropShadow: boolean;
  x: number;
  y: number;
}

interface FrameOverlaysState {
  goldenDoubleFrame: boolean;
  neonCornerBrackets: boolean;
  glassCardOverlay: boolean;
  vignette: boolean;
}

interface GeneratedGalleryItem {
  id: string;
  previewUrl: string;
  downloadUrl: string;
  prompt: string;
  aspect: AspectKey;
  width: number;
  height: number;
  providerLabel: string;
  modelUsed: string;
  isDirectFallback?: boolean;
}

interface LayerRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const ASPECT_CONFIG: Record<AspectKey, { w: number; h: number; label: string }> = {
  '9:16': { w: 720, h: 1280, label: '9:16 Reel (720×1280)' },
  '16:9': { w: 1280, h: 720, label: '16:9 YT (1280×720)' },
  '1:1': { w: 1024, h: 1024, label: '1:1 Post (1024×1024)' },
};

const CLOUDFLARE_IMAGE_ONLY_MODELS = [
  '@cf/black-forest-labs/flux-1-schnell',
  '@cf/stabilityai/stable-diffusion-xl-base-1.0',
];

const FONT_OPTIONS: Array<{ id: FontFamilyId; label: string; css: string; weight: number }> = [
  {
    id: 'noto',
    label: 'Noto Sans Devanagari',
    css: '"Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif',
    weight: 800,
  },
  {
    id: 'rozha',
    label: 'Rozha One (Royal Hindi)',
    css: '"Rozha One", "Noto Sans Devanagari", serif',
    weight: 400,
  },
  {
    id: 'khand',
    label: 'Khand (Bold Thumbnail)',
    css: '"Khand", "Noto Sans Devanagari", sans-serif',
    weight: 700,
  },
  {
    id: 'poppins',
    label: 'Poppins (Modern Creator)',
    css: '"Poppins", "Noto Sans Devanagari", sans-serif',
    weight: 800,
  },
  {
    id: 'jakarta',
    label: 'Plus Jakarta Sans',
    css: '"Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif',
    weight: 800,
  },
];

const TEXT_GRADIENT_PRESETS: Array<{
  id: GradientFillId;
  label: string;
  stops: [string, string] | null;
}> = [
  { id: 'solid', label: 'Solid Color', stops: null },
  { id: 'gold', label: 'Royal Gold', stops: ['#fef08a', '#f59e0b'] },
  { id: 'emerald', label: 'Emerald Glow', stops: ['#a7f3d0', '#10b981'] },
  { id: 'sunset', label: 'Sunset Fire', stops: ['#fde047', '#f97316'] },
  { id: 'cyber', label: 'Aqua Cyber', stops: ['#bae6fd', '#38bdf8'] },
];

const GRADIENT_PRESETS: Array<{ id: string; label: string; stops: [string, string] | null }> = [
  { id: 'emerald', label: 'Emerald Studio', stops: ['#052e16', '#09090b'] },
  { id: 'obsidian', label: 'Obsidian', stops: ['#09090b', '#18181b'] },
  { id: 'slate', label: 'Midnight Slate', stops: ['#0f172a', '#1e293b'] },
  { id: 'amber', label: 'Vedic Saffron', stops: ['#451a03', '#09090b'] },
  { id: 'indigo', label: 'Deep Indigo', stops: ['#1e1b4b', '#09090b'] },
  { id: 'none', label: 'No Overlay', stops: null },
];

const TEXT_COLORS = ['#ffffff', '#34d399', '#fbbf24', '#f87171', '#38bdf8', '#18181b'];
const STROKE_COLORS = ['#000000', '#18181b', '#ffffff', '#f59e0b', '#10b981'];

const DEFAULT_TEXT_LAYERS: TextLayer[] = [
  {
    id: 'headline',
    label: 'Headline',
    enabled: true,
    text: 'Build Apps on Mobile',
    fontId: 'noto',
    fontSize: 64,
    color: '#ffffff',
    gradient: 'emerald',
    backdropStyle: 'glass',
    strokeWidth: 2,
    strokeColor: '#000000',
    dropShadow: true,
    x: 0.5,
    y: 0.74,
  },
  {
    id: 'subheadline',
    label: 'Subheadline',
    enabled: true,
    text: 'मोबाइल से AI स्टूडियो · 100% Free & Local',
    fontId: 'poppins',
    fontSize: 28,
    color: '#f4f4f5',
    gradient: 'solid',
    backdropStyle: 'none',
    strokeWidth: 1,
    strokeColor: '#000000',
    dropShadow: true,
    x: 0.5,
    y: 0.86,
  },
  {
    id: 'badge',
    label: 'Badge / Watermark',
    enabled: true,
    text: 'OMNIFLOW STUDIO · PRO',
    fontId: 'khand',
    fontSize: 24,
    color: '#34d399',
    gradient: 'solid',
    backdropStyle: 'solid',
    strokeWidth: 0,
    strokeColor: '#000000',
    dropShadow: false,
    x: 0.5,
    y: 0.12,
  },
];

interface CreatorTemplate {
  id: string;
  label: string;
  badge: string;
  aspect: AspectKey;
  prompt: string;
  gradientId: string;
  overlayOpacity: number;
  frames: FrameOverlaysState;
  layers: TextLayer[];
}

const CREATOR_TEMPLATES: CreatorTemplate[] = [
  {
    id: 'yt_thumb',
    label: 'YouTube Thumbnail',
    badge: '16:9',
    aspect: '16:9',
    prompt: 'dramatic tech creator studio desk neon emerald rim light ultra sharp 8k youtube thumbnail background',
    gradientId: 'obsidian',
    overlayOpacity: 44,
    frames: {
      goldenDoubleFrame: false,
      neonCornerBrackets: true,
      glassCardOverlay: false,
      vignette: true,
    },
    layers: [
      {
        id: 'headline',
        label: 'Headline',
        enabled: true,
        text: '5 AI TRICKS THAT CHANGED EVERYTHING!',
        fontId: 'khand',
        fontSize: 76,
        color: '#ffffff',
        gradient: 'gold',
        backdropStyle: 'solid',
        strokeWidth: 4,
        strokeColor: '#000000',
        dropShadow: true,
        x: 0.5,
        y: 0.68,
      },
      {
        id: 'subheadline',
        label: 'Subheadline',
        enabled: true,
        text: 'मोबाइल से Pro Studio · 100% Free Workflow',
        fontId: 'noto',
        fontSize: 30,
        color: '#ffffff',
        gradient: 'solid',
        backdropStyle: 'glass',
        strokeWidth: 1,
        strokeColor: '#000000',
        dropShadow: true,
        x: 0.5,
        y: 0.87,
      },
      {
        id: 'badge',
        label: 'Badge / Watermark',
        enabled: true,
        text: 'NEW 2026 GUIDE',
        fontId: 'poppins',
        fontSize: 22,
        color: '#fbbf24',
        gradient: 'solid',
        backdropStyle: 'solid',
        strokeWidth: 0,
        strokeColor: '#000000',
        dropShadow: false,
        x: 0.18,
        y: 0.13,
      },
    ],
  },
  {
    id: 'reel_cover',
    label: 'Instagram Reel Cover',
    badge: '9:16',
    aspect: '9:16',
    prompt: 'cinematic vertical moody neon portrait dark emerald cyberpunk studio bokeh aesthetic',
    gradientId: 'emerald',
    overlayOpacity: 48,
    frames: {
      goldenDoubleFrame: false,
      neonCornerBrackets: true,
      glassCardOverlay: false,
      vignette: true,
    },
    layers: [
      {
        id: 'headline',
        label: 'Headline',
        enabled: true,
        text: 'मोबाइल से बनाओ Viral Reels',
        fontId: 'poppins',
        fontSize: 64,
        color: '#ffffff',
        gradient: 'emerald',
        backdropStyle: 'glass',
        strokeWidth: 2,
        strokeColor: '#000000',
        dropShadow: true,
        x: 0.5,
        y: 0.48,
      },
      {
        id: 'subheadline',
        label: 'Subheadline',
        enabled: true,
        text: 'ZERO PAID APPS · 60FPS STUDIO QUALITY',
        fontId: 'khand',
        fontSize: 30,
        color: '#e4e4e7',
        gradient: 'solid',
        backdropStyle: 'none',
        strokeWidth: 1,
        strokeColor: '#000000',
        dropShadow: true,
        x: 0.5,
        y: 0.62,
      },
      {
        id: 'badge',
        label: 'Badge / Watermark',
        enabled: true,
        text: 'WATCH TILL END',
        fontId: 'poppins',
        fontSize: 22,
        color: '#34d399',
        gradient: 'solid',
        backdropStyle: 'solid',
        strokeWidth: 0,
        strokeColor: '#000000',
        dropShadow: false,
        x: 0.5,
        y: 0.14,
      },
    ],
  },
  {
    id: 'panchang',
    label: 'Daily Panchang Card',
    badge: '9:16',
    aspect: '9:16',
    prompt: 'sacred golden sunrise over ancient indian temple silhouette warm saffron sky devotional vedic mandala glow vertical',
    gradientId: 'amber',
    overlayOpacity: 54,
    frames: {
      goldenDoubleFrame: true,
      neonCornerBrackets: false,
      glassCardOverlay: true,
      vignette: true,
    },
    layers: [
      {
        id: 'headline',
        label: 'Headline',
        enabled: true,
        text: 'आज का पंचांग · शुभ मुहूर्त',
        fontId: 'rozha',
        fontSize: 62,
        color: '#fef08a',
        gradient: 'gold',
        backdropStyle: 'none',
        strokeWidth: 2,
        strokeColor: '#451a03',
        dropShadow: true,
        x: 0.5,
        y: 0.44,
      },
      {
        id: 'subheadline',
        label: 'Subheadline',
        enabled: true,
        text: 'तिथि: शुक्ल पक्ष · नक्षत्र: रोहिणी · अभिजीत: 11:54 AM - 12:46 PM',
        fontId: 'noto',
        fontSize: 28,
        color: '#fef3c7',
        gradient: 'solid',
        backdropStyle: 'glass',
        strokeWidth: 1,
        strokeColor: '#451a03',
        dropShadow: true,
        x: 0.5,
        y: 0.61,
      },
      {
        id: 'badge',
        label: 'Badge / Watermark',
        enabled: true,
        text: '॥ शुभ प्रभात · दैनिक पंचांग ॥',
        fontId: 'noto',
        fontSize: 24,
        color: '#fbbf24',
        gradient: 'solid',
        backdropStyle: 'solid',
        strokeWidth: 0,
        strokeColor: '#451a03',
        dropShadow: false,
        x: 0.5,
        y: 0.16,
      },
    ],
  },
  {
    id: 'quote_post',
    label: 'Quote Post',
    badge: '1:1',
    aspect: '1:1',
    prompt: 'minimalist serene starry night cosmic nebula mountain peak glowing horizon editorial photography square',
    gradientId: 'indigo',
    overlayOpacity: 52,
    frames: {
      goldenDoubleFrame: false,
      neonCornerBrackets: false,
      glassCardOverlay: true,
      vignette: true,
    },
    layers: [
      {
        id: 'headline',
        label: 'Headline',
        enabled: true,
        text: '“छोटे कदम रोज़ाना, बड़ी कामयाबी लाते हैं।”',
        fontId: 'noto',
        fontSize: 54,
        color: '#ffffff',
        gradient: 'solid',
        backdropStyle: 'none',
        strokeWidth: 0,
        strokeColor: '#000000',
        dropShadow: true,
        x: 0.5,
        y: 0.46,
      },
      {
        id: 'subheadline',
        label: 'Subheadline',
        enabled: true,
        text: '— DAILY CREATOR MINDSET',
        fontId: 'poppins',
        fontSize: 24,
        color: '#34d399',
        gradient: 'solid',
        backdropStyle: 'none',
        strokeWidth: 0,
        strokeColor: '#000000',
        dropShadow: true,
        x: 0.5,
        y: 0.64,
      },
      {
        id: 'badge',
        label: 'Badge / Watermark',
        enabled: true,
        text: '@OMNIFLOW',
        fontId: 'khand',
        fontSize: 22,
        color: '#e4e4e7',
        gradient: 'solid',
        backdropStyle: 'glass',
        strokeWidth: 0,
        strokeColor: '#000000',
        dropShadow: false,
        x: 0.5,
        y: 0.86,
      },
    ],
  },
];

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function normalizeImageEngine(engine: ImageGenerationEngine): ImageGenerationEngine {
  if (engine === 'cloudflare' || engine === 'huggingface' || engine === 'pollinations') {
    return engine;
  }
  return 'auto';
}

interface AccordionSectionProps {
  title: string;
  subtitle?: string;
  icon: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

function AccordionSection({
  title,
  subtitle,
  icon,
  open,
  onToggle,
  children,
}: AccordionSectionProps) {
  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/45">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-[48px] w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors hover:bg-zinc-900/80"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="text-emerald-400">{icon}</span>
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-zinc-100">{title}</div>
            {subtitle && <div className="truncate text-[11px] text-zinc-400">{subtitle}</div>}
          </div>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200 ${
            open ? 'rotate-180 text-emerald-400' : ''
          }`}
        />
      </button>
      {open && <div className="space-y-3 border-t border-zinc-800/80 p-4">{children}</div>}
    </section>
  );
}

export function CanvasImageEditor({
  apiKeys = [],
  videoApiKeys = [],
  cloudflareConfig,
  lockedImageModel = null,
  onLockImageModel,
  onUnlockImageModel,
  onChangeCloudflareModel,
  onRecordCloudflareUsage,
  onKeyHealthUpdate,
  onSendImageToVideoStudio,
  onNavigateKeys,
}: CanvasImageEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stickerInputRef = useRef<HTMLInputElement>(null);
  const generatedObjectUrlRef = useRef<string | null>(null);
  const stickerObjectUrlRef = useRef<string | null>(null);
  const galleryBlobUrlsRef = useRef<string[]>([]);

  // Bounding boxes in canvas coordinates for interactive touch/pointer drag of ALL 3 text layers + sticker
  const textBoundsMapRef = useRef<Partial<Record<TextLayerId, LayerRect>>>({});
  const stickerBoundsRef = useRef<LayerRect | null>(null);
  const dragStateRef = useRef<{
    target: 'sticker' | TextLayerId;
    startCanvasX: number;
    startCanvasY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const [aspect, setAspect] = useState<AspectKey>('9:16');
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [directFallbackImgUrl, setDirectFallbackImgUrl] = useState<string | null>(null);
  const [imageOriginLabel, setImageOriginLabel] = useState<string>('Gradient canvas');
  const [generatedGallery, setGeneratedGallery] = useState<GeneratedGalleryItem[]>([]);
  const [characterSheetModalOpen, setCharacterSheetModalOpen] = useState(false);

  const [imageEngine, setImageEngine] = useState<ImageGenerationEngine>(() =>
    normalizeImageEngine(loadMediaEnginePrefs().imageEngine),
  );
  const [promptInput, setPromptInput] = useState(
    'minimalist dark developer desk studio lighting editorial photography',
  );
  const [hdPromptEnhance, setHdPromptEnhance] = useState(true);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [statusTelemetry, setStatusTelemetry] = useState<ImageGenStatusEvent>({
    engine: 'Ready',
    message: 'Cloudflare · HF FLUX · Pollinations Zero-CORS · Procedural Studio Backdrops',
    level: 'info',
  });

  // Up to 3 Independent Text Layers (Headline, Subheadline, Badge/Watermark)
  const [textLayers, setTextLayers] = useState<TextLayer[]>(DEFAULT_TEXT_LAYERS);
  const [selectedLayerId, setSelectedLayerId] = useState<TextLayerId>('headline');

  // Toggleable Pro Shape & Frame Overlays
  const [frames, setFrames] = useState<FrameOverlaysState>({
    goldenDoubleFrame: false,
    neonCornerBrackets: false,
    glassCardOverlay: false,
    vignette: true,
  });

  // Logo / PNG Sticker Layer State
  const [stickerImg, setStickerImg] = useState<HTMLImageElement | null>(null);
  const [stickerName, setStickerName] = useState<string | null>(null);
  const [stickerPosXY, setStickerPosXY] = useState<{ x: number; y: number }>({ x: 0.82, y: 0.14 });
  const [stickerScale, setStickerScale] = useState(24);
  const [stickerOpacity, setStickerOpacity] = useState(100);
  const [stickerRadius, setStickerRadius] = useState(14);
  const [activeDragLayer, setActiveDragLayer] = useState<'sticker' | TextLayerId | null>(null);

  // Backdrop & Filters
  const [gradientId, setGradientId] = useState('emerald');
  const [overlayOpacity, setOverlayOpacity] = useState(55);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(105);
  const [blur, setBlur] = useState(0);
  const [cropZoom, setCropZoom] = useState(100);

  // Font load trigger so Google Fonts render cleanly on canvas immediately
  const [fontTick, setFontTick] = useState(0);

  // Collapsible Mobile Accordions
  const [openAccordions, setOpenAccordions] = useState<Record<AccordionKey, boolean>>({
    templates: true,
    generator: true,
    typography: true,
    frames: false,
    sticker: false,
    filters: false,
  });

  const toggleAccordion = (key: AccordionKey) => {
    setOpenAccordions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeLayer = useMemo(
    () => textLayers.find((l) => l.id === selectedLayerId) || textLayers[0],
    [textLayers, selectedLayerId],
  );

  const updateLayer = (id: TextLayerId, patch: Partial<TextLayer>) => {
    setTextLayers((prev) => prev.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer)));
  };

  const activeHfKey = useMemo(
    () =>
      apiKeys
        .filter(
          (k) =>
            k.enabled &&
            (k.provider === 'huggingface' || k.apiKey.trim().startsWith('hf_')) &&
            k.apiKey.trim().length > 0,
        )
        .sort((a, b) => a.priority - b.priority)[0] || null,
    [apiKeys],
  );
  const cloudflareReady = useMemo(
    () => isCloudflareConfigured(cloudflareConfig),
    [cloudflareConfig],
  );

  // Trigger canvas redraw once Devanagari / Rozha One / Khand / Poppins finish loading
  useEffect(() => {
    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.ready.then(() => setFontTick((n) => n + 1));
    }
  }, [textLayers]);

  // Memory cleanup on unmount
  useEffect(() => {
    return () => {
      if (generatedObjectUrlRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(generatedObjectUrlRef.current);
      }
      if (stickerObjectUrlRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(stickerObjectUrlRef.current);
      }
      for (const u of galleryBlobUrlsRef.current) {
        if (u.startsWith('blob:')) URL.revokeObjectURL(u);
      }
    };
  }, []);

  const { w, h } = ASPECT_CONFIG[aspect];

  // Quick alignment snap for currently selected text layer
  const handleSnapSelectedLayer = (pos: TextPosition) => {
    updateLayer(activeLayer.id, {
      x: 0.5,
      y: pos === 'top' ? 0.16 : pos === 'center' ? 0.5 : 0.84,
    });
  };

  const handleApplyTemplate = (tpl: CreatorTemplate) => {
    setAspect(tpl.aspect);
    setPromptInput(tpl.prompt);
    setGradientId(tpl.gradientId);
    setOverlayOpacity(tpl.overlayOpacity);
    setFrames(tpl.frames);
    setTextLayers(tpl.layers.map((l) => ({ ...l })));
    setSelectedLayerId('headline');
    setStatusTelemetry({
      engine: 'Template Applied',
      message: `${tpl.label} (${tpl.badge}) with 3 text layers & frame overlay applied — tap Generate for matching artwork.`,
      level: 'ok',
    });
  };

  // Redraw Multi-Layer Interactive HTML5 Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);

    // 1. Base backdrop gradient
    const preset = GRADIENT_PRESETS.find((g) => g.id === gradientId) || GRADIENT_PRESETS[0];
    if (preset.stops) {
      const baseGrad = ctx.createLinearGradient(0, 0, w, h);
      baseGrad.addColorStop(0, preset.stops[0]);
      baseGrad.addColorStop(1, preset.stops[1]);
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Uploaded or AI-generated image with cover-crop & filters
    if (sourceImg && sourceImg.naturalWidth > 0) {
      ctx.save();
      ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) blur(${blur}px)`;

      const imgRatio = sourceImg.naturalWidth / sourceImg.naturalHeight;
      const canvasRatio = w / h;
      const zoomFactor = cropZoom / 100;

      let drawW = w * zoomFactor;
      let drawH = h * zoomFactor;
      if (imgRatio > canvasRatio) {
        drawW = drawH * imgRatio;
      } else {
        drawH = drawW / imgRatio;
      }

      const dx = (w - drawW) / 2;
      const dy = (h - drawH) / 2;
      ctx.drawImage(sourceImg, dx, dy, drawW, drawH);
      ctx.restore();

      if (preset.stops && overlayOpacity > 0) {
        ctx.save();
        ctx.globalAlpha = overlayOpacity / 100;
        const scrim = ctx.createLinearGradient(0, 0, 0, h);
        scrim.addColorStop(0, 'rgba(9, 9, 11, 0.15)');
        scrim.addColorStop(1, preset.stops[0]);
        ctx.fillStyle = scrim;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
    }

    // 3. Shape & Frame Overlays (Vignette, Glass Card, Golden Double Frame, Neon Corner Brackets)
    const minDim = Math.min(w, h);
    if (frames.vignette) {
      ctx.save();
      const vig = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        minDim * 0.25,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.78,
      );
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.68)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    if (frames.glassCardOverlay) {
      ctx.save();
      const padX = Math.round(w * 0.08);
      const padY = Math.round(h * 0.1);
      const cardW = w - padX * 2;
      const cardH = h - padY * 2;
      const rad = Math.round(minDim * 0.045);
      drawRoundedRectPath(ctx, padX, padY, cardW, cardH, rad);
      const cardFill = ctx.createLinearGradient(padX, padY, padX + cardW, padY + cardH);
      cardFill.addColorStop(0, 'rgba(15, 23, 30, 0.44)');
      cardFill.addColorStop(1, 'rgba(9, 9, 11, 0.62)');
      ctx.fillStyle = cardFill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.stroke();
      ctx.restore();
    }

    if (frames.goldenDoubleFrame) {
      ctx.save();
      const m1 = Math.round(minDim * 0.04);
      const m2 = Math.round(minDim * 0.058);
      const r1 = Math.round(minDim * 0.025);
      const r2 = Math.round(minDim * 0.018);

      const goldGrad = ctx.createLinearGradient(0, 0, w, h);
      goldGrad.addColorStop(0, '#fef08a');
      goldGrad.addColorStop(0.5, '#f59e0b');
      goldGrad.addColorStop(1, '#fde047');

      ctx.shadowColor = 'rgba(245, 158, 11, 0.45)';
      ctx.shadowBlur = 14;
      drawRoundedRectPath(ctx, m1, m1, w - m1 * 2, h - m1 * 2, r1);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = goldGrad;
      ctx.stroke();

      ctx.shadowBlur = 0;
      drawRoundedRectPath(ctx, m2, m2, w - m2 * 2, h - m2 * 2, r2);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.72)';
      ctx.stroke();

      // Corner diamond ornaments
      const corners: Array<[number, number]> = [
        [m2, m2],
        [w - m2, m2],
        [m2, h - m2],
        [w - m2, h - m2],
      ];
      ctx.fillStyle = '#fde047';
      for (const [cx, cy] of corners) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-5, -5, 10, 10);
        ctx.restore();
      }
      ctx.restore();
    }

    if (frames.neonCornerBrackets) {
      ctx.save();
      const inset = Math.round(minDim * 0.048);
      const arm = Math.round(minDim * 0.11);
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = Math.max(4, Math.round(minDim * 0.008));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = '#10b981';
      ctx.shadowBlur = 22;

      // Top-left
      ctx.beginPath();
      ctx.moveTo(inset, inset + arm);
      ctx.lineTo(inset, inset);
      ctx.lineTo(inset + arm, inset);
      ctx.stroke();

      // Top-right
      ctx.beginPath();
      ctx.moveTo(w - inset - arm, inset);
      ctx.lineTo(w - inset, inset);
      ctx.lineTo(w - inset, inset + arm);
      ctx.stroke();

      // Bottom-left
      ctx.beginPath();
      ctx.moveTo(inset, h - inset - arm);
      ctx.lineTo(inset, h - inset);
      ctx.lineTo(inset + arm, h - inset);
      ctx.stroke();

      // Bottom-right
      ctx.beginPath();
      ctx.moveTo(w - inset - arm, h - inset);
      ctx.lineTo(w - inset, h - inset);
      ctx.lineTo(w - inset, h - inset - arm);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Logo / PNG Sticker Layer (draggable + scale + opacity + corner-radius)
    if (stickerImg && stickerImg.naturalWidth > 0) {
      const targetW = Math.round((minDim * stickerScale) / 100);
      const aspectRatio = stickerImg.naturalHeight / Math.max(1, stickerImg.naturalWidth);
      const targetH = Math.round(targetW * aspectRatio);
      const sx = Math.round(stickerPosXY.x * w - targetW / 2);
      const sy = Math.round(stickerPosXY.y * h - targetH / 2);
      const radiusPx = Math.round((Math.min(targetW, targetH) * stickerRadius) / 100);

      stickerBoundsRef.current = { x: sx, y: sy, w: targetW, h: targetH };

      ctx.save();
      ctx.globalAlpha = Math.max(0.05, Math.min(1, stickerOpacity / 100));
      drawRoundedRectPath(ctx, sx, sy, targetW, targetH, radiusPx);
      ctx.clip();
      ctx.drawImage(stickerImg, sx, sy, targetW, targetH);
      ctx.restore();

      if (activeDragLayer === 'sticker') {
        ctx.save();
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(sx - 4, sy - 4, targetW + 8, targetH + 8);
        ctx.restore();
      }
    } else {
      stickerBoundsRef.current = null;
    }

    // 5. Multi-Text Layers (up to 3 independent draggable layers: Headline, Subheadline, Badge/Watermark)
    const nextBounds: Partial<Record<TextLayerId, LayerRect>> = {};
    for (const layer of textLayers) {
      const trimmed = layer.text.trim();
      if (!layer.enabled || !trimmed) continue;

      const fontMeta = FONT_OPTIONS.find((f) => f.id === layer.fontId) || FONT_OPTIONS[0];
      const paddingX = Math.round(w * 0.08);
      const maxTextW = w - paddingX * 2;
      const scaledFont = Math.max(16, Math.round((layer.fontSize * minDim) / 720));
      const fontStr = `${fontMeta.weight} ${scaledFont}px ${fontMeta.css}`;

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = fontStr;

      const lines = wrapCanvasText(ctx, trimmed, maxTextW);
      const maxMeasured = lines.reduce((m, line) => Math.max(m, ctx.measureText(line).width), 0);
      const lineHeight = Math.round(scaledFont * 1.2);
      const totalHeight = lines.length * lineHeight;

      const centerX = Math.round(layer.x * w);
      const centerY = Math.round(layer.y * h);
      const boxPadX = Math.round(minDim * (layer.id === 'badge' ? 0.036 : 0.042));
      const boxPadY = Math.round(minDim * (layer.id === 'badge' ? 0.018 : 0.026));
      const contentW = Math.min(maxTextW, maxMeasured);
      const boxW = contentW + boxPadX * 2;
      const boxH = totalHeight + boxPadY * 2;
      const boxX = centerX - boxW / 2;
      const boxY = centerY - boxH / 2;

      nextBounds[layer.id] = { x: boxX, y: boxY, w: boxW, h: boxH };

      // Optional Glassmorphism / Solid Pill Backdrop behind this layer
      if (layer.backdropStyle !== 'none') {
        ctx.save();
        const boxRad = layer.id === 'badge' ? Math.round(boxH / 2) : Math.round(minDim * 0.028);
        drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, boxRad);
        if (layer.backdropStyle === 'glass') {
          ctx.fillStyle = 'rgba(9, 9, 11, 0.56)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(16, 185, 129, 0.7)';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
        ctx.restore();
      }

      if (layer.dropShadow) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = 16;
        ctx.shadowOffsetY = 4;
      }

      const startY = centerY - totalHeight / 2;
      let cursorY = startY + lineHeight / 2;

      const gradPreset = TEXT_GRADIENT_PRESETS.find((g) => g.id === layer.gradient);
      if (gradPreset?.stops) {
        const tg = ctx.createLinearGradient(
          centerX - contentW / 2,
          startY,
          centerX + contentW / 2,
          startY + totalHeight,
        );
        tg.addColorStop(0, gradPreset.stops[0]);
        tg.addColorStop(1, gradPreset.stops[1]);
        ctx.fillStyle = tg;
      } else {
        ctx.fillStyle = layer.color;
      }

      ctx.font = fontStr;
      ctx.lineJoin = 'round';
      for (const line of lines) {
        if (layer.strokeWidth > 0) {
          ctx.strokeStyle = layer.strokeColor;
          ctx.lineWidth = layer.strokeWidth * 2;
          ctx.strokeText(line, centerX, cursorY, maxTextW);
        }
        ctx.fillText(line, centerX, cursorY, maxTextW);
        cursorY += lineHeight;
      }

      if (activeDragLayer === layer.id) {
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(boxX - 5, boxY - 5, boxW + 10, boxH + 10);
      }

      ctx.restore();
    }
    textBoundsMapRef.current = nextBounds;
  }, [
    w,
    h,
    sourceImg,
    textLayers,
    frames,
    stickerImg,
    stickerPosXY,
    stickerScale,
    stickerOpacity,
    stickerRadius,
    activeDragLayer,
    gradientId,
    overlayOpacity,
    brightness,
    contrast,
    blur,
    cropZoom,
    fontTick,
  ]);

  const toCanvasCoords = (e: PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const hitTestRect = (pt: { x: number; y: number }, r: LayerRect | null | undefined): boolean => {
    if (!r) return false;
    const pad = 20;
    return pt.x >= r.x - pad && pt.x <= r.x + r.w + pad && pt.y >= r.y - pad && pt.y <= r.y + r.h + pad;
  };

  const handleCanvasPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const pt = toCanvasCoords(e);

    // Hit-test text layers from top-most to bottom-most (badge -> subheadline -> headline)
    const hitOrder: TextLayerId[] = ['badge', 'subheadline', 'headline'];
    for (const lid of hitOrder) {
      if (hitTestRect(pt, textBoundsMapRef.current[lid])) {
        const layer = textLayers.find((l) => l.id === lid);
        if (!layer) continue;
        e.currentTarget.setPointerCapture(e.pointerId);
        setSelectedLayerId(lid);
        setActiveDragLayer(lid);
        dragStateRef.current = {
          target: lid,
          startCanvasX: pt.x,
          startCanvasY: pt.y,
          origX: layer.x,
          origY: layer.y,
        };
        return;
      }
    }

    if (hitTestRect(pt, stickerBoundsRef.current)) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setActiveDragLayer('sticker');
      dragStateRef.current = {
        target: 'sticker',
        startCanvasX: pt.x,
        startCanvasY: pt.y,
        origX: stickerPosXY.x,
        origY: stickerPosXY.y,
      };
    }
  };

  const handleCanvasPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const pt = toCanvasCoords(e);
    const dxNorm = (pt.x - drag.startCanvasX) / w;
    const dyNorm = (pt.y - drag.startCanvasY) / h;
    const nextX = Math.max(0.06, Math.min(0.94, drag.origX + dxNorm));
    const nextY = Math.max(0.06, Math.min(0.94, drag.origY + dyNorm));
    if (drag.target === 'sticker') {
      setStickerPosXY({ x: nextX, y: nextY });
    } else {
      updateLayer(drag.target, { x: nextX, y: nextY });
    }
  };

  const handleCanvasPointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!dragStateRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
    setActiveDragLayer(null);
  };

  const handleUploadImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (generatedObjectUrlRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(generatedObjectUrlRef.current);
      }
      generatedObjectUrlRef.current = objUrl;
      setDirectFallbackImgUrl(null);
      setSourceImg(img);
      setImageOriginLabel(file.name);
      setStatusTelemetry({
        engine: 'Local Upload',
        message: `Loaded "${file.name}" (${img.naturalWidth}×${img.naturalHeight}px · untainted Canvas)`,
        level: 'ok',
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      setStatusTelemetry({
        engine: 'Local Upload',
        message: 'Could not decode selected image file.',
        level: 'error',
      });
    };
    img.src = objUrl;
    e.target.value = '';
  };

  const handleUploadSticker = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (stickerObjectUrlRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(stickerObjectUrlRef.current);
      }
      stickerObjectUrlRef.current = objUrl;
      setStickerImg(img);
      setStickerName(file.name);
      setOpenAccordions((prev) => ({ ...prev, sticker: true }));
      setStatusTelemetry({
        engine: 'Sticker Layer',
        message: `Added "${file.name}" — drag directly on canvas to reposition.`,
        level: 'ok',
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
    };
    img.src = objUrl;
    e.target.value = '';
  };

  const handleChangeEngine = (next: ImageGenerationEngine) => {
    const clean = normalizeImageEngine(next);
    setImageEngine(clean);
    saveMediaEnginePrefs({ imageEngine: clean });
  };

  const downloadUrlAsPng = async (
    url: string,
    filename: string,
    targetW = w,
    targetH = h,
  ) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image cross-origin decode failed'));
        img.src = url;
      });
      const offscreen = document.createElement('canvas');
      offscreen.width = img.naturalWidth || targetW;
      offscreen.height = img.naturalHeight || targetH;
      const octx = offscreen.getContext('2d');
      if (octx) {
        octx.drawImage(img, 0, 0, offscreen.width, offscreen.height);
        const pngData = offscreen.toDataURL('image/png');
        const anchor = document.createElement('a');
        anchor.href = pngData;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        return;
      }
    } catch {
      // Fall through to direct anchor download
    }

    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const handleGenerateAiImage = async () => {
    const cleaned = promptInput.trim();
    if (!cleaned || loadingRemote) return;
    setLoadingRemote(true);
    setStatusTelemetry({
      engine: imageEngine === 'auto' ? 'Auto Image Router' : imageEngine.toUpperCase(),
      message: 'Starting zero-CORS image pipeline (Cloudflare → HF FLUX → Pollinations → Studio Backdrop)...',
      level: 'info',
    });

    try {
      const result = await generateImageWithFallback({
        prompt: cleaned,
        width: w,
        height: h,
        aspect,
        engine: imageEngine,
        apiKeys,
        videoApiKeys,
        cloudflareConfig,
        enhancePrompt: hdPromptEnhance,
        variantIndex: generatedGallery.length,
        onStatus: (ev) => setStatusTelemetry(ev),
        onKeyHealthUpdate,
      });

      if (result.engineUsed === 'cloudflare') {
        onRecordCloudflareUsage?.();
      }

      const previewSrc = result.objectUrl || result.dataUrl;
      if (previewSrc.startsWith('blob:')) {
        galleryBlobUrlsRef.current.push(previewSrc);
      }

      const galleryEntry: GeneratedGalleryItem = {
        id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        previewUrl: result.dataUrl || previewSrc,
        downloadUrl: result.dataUrl || previewSrc,
        prompt: cleaned,
        aspect,
        width: w,
        height: h,
        providerLabel: result.providerLabel,
        modelUsed: result.modelUsed,
        isDirectFallback: result.isDirectImgFallback,
      };

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (generatedObjectUrlRef.current?.startsWith('blob:')) {
          URL.revokeObjectURL(generatedObjectUrlRef.current);
        }
        generatedObjectUrlRef.current = result.objectUrl;
        setDirectFallbackImgUrl(null);
        setSourceImg(img);
        setImageOriginLabel(`${result.providerLabel} · ${result.modelUsed}`);
        setGeneratedGallery((prev) => [galleryEntry, ...prev].slice(0, 6));
        setStatusTelemetry({
          engine: result.providerLabel,
          message:
            result.fallbackNote ||
            `Ready (${result.modelUsed} · ${w}×${h}px · untainted Canvas export)`,
          level: result.modelUsed.startsWith('procedural-') ? 'warn' : 'ok',
        });
        setLoadingRemote(false);
      };
      img.onerror = () => {
        setDirectFallbackImgUrl(result.dataUrl || previewSrc);
        setSourceImg(null);
        setImageOriginLabel(result.providerLabel);
        setGeneratedGallery((prev) => [galleryEntry, ...prev].slice(0, 6));
        setStatusTelemetry({
          engine: result.providerLabel,
          message: 'Decoded via direct image fallback.',
          level: 'warn',
        });
        setLoadingRemote(false);
      };
      img.src = result.objectUrl || result.dataUrl;
    } catch (err) {
      setLoadingRemote(false);
      setStatusTelemetry({
        engine: 'Generation Error',
        message:
          err instanceof Error
            ? err.message
            : 'Image generation failed across providers. Check network or upload a local photo.',
        level: 'error',
      });
    }
  };

  const handleExport = (format: 'png' | 'jpeg') => {
    if (directFallbackImgUrl && !sourceImg) {
      void downloadUrlAsPng(
        directFallbackImgUrl,
        `omniflow-image-${aspect.replace(':', 'x')}-${Date.now()}.png`,
        w,
        h,
      );
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const mime = format === 'png' ? 'image/png' : 'image/jpeg';
      const dataUrl = canvas.toDataURL(mime, 0.94);
      const anchor = document.createElement('a');
      anchor.href = dataUrl;
      anchor.download = `omniflow-poster-${aspect.replace(':', 'x')}-${Date.now()}.${format === 'jpeg' ? 'jpg' : 'png'}`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } catch (err) {
      setStatusTelemetry({
        engine: 'Export Blocked',
        message:
          err instanceof Error
            ? `Canvas export error: ${err.message}`
            : 'Canvas export blocked — regenerate with Pollinations FLUX Blob.',
        level: 'error',
      });
    }
  };

  const statusToneClass =
    statusTelemetry.level === 'ok'
      ? 'border-emerald-500/40 bg-emerald-950/35 text-emerald-200'
      : statusTelemetry.level === 'warn'
        ? 'border-amber-500/40 bg-amber-950/35 text-amber-200'
        : statusTelemetry.level === 'error'
          ? 'border-rose-500/45 bg-rose-950/40 text-rose-200'
          : 'border-zinc-700/80 bg-zinc-900/80 text-zinc-200';

  const cfModels = useMemo(() => {
    const list = new Set<string>(CLOUDFLARE_IMAGE_ONLY_MODELS);
    if (
      cloudflareConfig?.modelId &&
      /flux-1-schnell|stable-diffusion-xl|sdxl/i.test(cloudflareConfig.modelId)
    ) {
      list.add(cloudflareConfig.modelId);
    }
    return Array.from(list);
  }, [cloudflareConfig?.modelId]);

  const activeFrameCount = Object.values(frames).filter(Boolean).length;
  const enabledLayerCount = textLayers.filter((l) => l.enabled && l.text.trim()).length;
  const headlineText = textLayers.find((l) => l.id === 'headline')?.text || 'Poster Scene';

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Live Telemetry + Interactive Multi-Layer Canvas Stage */}
      <div className="space-y-3 lg:col-span-7">
        {/* Live Status & Error Telemetry Bar directly above Canvas */}
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${statusToneClass}`}
          role="status"
          aria-live="polite"
        >
          <div className="flex min-w-0 items-center gap-2">
            {loadingRemote ? (
              <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-400" />
            ) : statusTelemetry.level === 'error' || statusTelemetry.level === 'warn' ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            )}
            <span className="shrink-0 rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold">
              {statusTelemetry.engine}
            </span>
            <span className="truncate">{statusTelemetry.message}</span>
          </div>
          <span className="shrink-0 font-mono text-[11px] tabular-nums opacity-75">
            {w}×{h}
          </span>
        </div>

        {/* Interactive Canvas Stage (touch/pointer drag ALL 3 text layers & logo sticker) */}
        <div className="relative flex items-center justify-center overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40 p-2.5 sm:p-3">
          {directFallbackImgUrl && !sourceImg ? (
            <img
              src={directFallbackImgUrl}
              crossOrigin="anonymous"
              alt={promptInput}
              className="max-h-[440px] max-w-full rounded-lg border border-zinc-800/80 object-contain shadow-lg"
            />
          ) : (
            <canvas
              ref={canvasRef}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
              className="max-h-[440px] max-w-full cursor-grab touch-none rounded-lg border border-zinc-800/80 object-contain shadow-lg active:cursor-grabbing"
            />
          )}
          {!directFallbackImgUrl && (
            <div className="pointer-events-none absolute bottom-4 left-4 inline-flex items-center gap-1 rounded-md bg-zinc-950/80 px-2 py-1 text-[10.5px] text-zinc-300 backdrop-blur">
              <Move className="h-3 w-3 text-emerald-400" />
              <span>Drag Headline, Subheadline, Badge, or Logo directly on canvas</span>
            </div>
          )}
        </div>

        {/* Export + Reel Handoff Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport('png')}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>Download PNG</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('jpeg')}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-xs font-semibold text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>JPG</span>
          </button>
          {onSendImageToVideoStudio && (
            <button
              type="button"
              onClick={() => {
                let targetUrl = directFallbackImgUrl || '';
                if (!targetUrl && canvasRef.current) {
                  try {
                    targetUrl = canvasRef.current.toDataURL('image/png');
                  } catch {
                    targetUrl = generatedGallery[0]?.previewUrl || '';
                  }
                }
                if (targetUrl) {
                  onSendImageToVideoStudio(
                    targetUrl,
                    headlineText.trim() || 'Poster Scene',
                    promptInput.trim(),
                  );
                }
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/10 px-3.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20 whitespace-nowrap"
            >
              <Film className="h-4 w-4" />
              <span>Send to Reel</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setCharacterSheetModalOpen(true)}
            title="Slice a 4-pose or 8-pose character sheet with automatic background eraser and bind it to MP4 Studio"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-cyan-500/45 bg-cyan-500/12 px-3.5 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/20 hover:text-white whitespace-nowrap"
          >
            <Grid2x2 className="h-4 w-4" />
            <span>Import 4/8-Pose Sheet</span>
          </button>
        </div>

        {/* Aspect Ratio Selector */}
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-zinc-900 p-1">
          {(Object.keys(ASPECT_CONFIG) as AspectKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setAspect(key)}
              className={`min-h-[44px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                aspect === key
                  ? 'bg-zinc-800 text-emerald-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {ASPECT_CONFIG[key].label}
            </button>
          ))}
        </div>

        {/* Generated Gallery Strip */}
        {generatedGallery.length > 0 && (
          <div className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/35 p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-zinc-200">
                Recent Artwork ({generatedGallery.length})
              </span>
              <span className="font-mono text-[11px] text-zinc-500">{imageOriginLabel}</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {generatedGallery.map((item) => (
                <div
                  key={item.id}
                  className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setAspect(item.aspect);
                      const img = new Image();
                      img.crossOrigin = 'anonymous';
                      img.onload = () => {
                        setDirectFallbackImgUrl(null);
                        setSourceImg(img);
                      };
                      img.src = item.previewUrl;
                      setImageOriginLabel(item.providerLabel);
                    }}
                    className="block w-full bg-zinc-900/60"
                  >
                    <img
                      src={item.previewUrl}
                      crossOrigin="anonymous"
                      alt={item.prompt}
                      className="h-28 w-full object-cover"
                    />
                  </button>
                  <div className="flex items-center gap-1 p-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void downloadUrlAsPng(
                          item.downloadUrl,
                          `omniflow-${item.aspect.replace(':', 'x')}-${item.id}.png`,
                          item.width,
                          item.height,
                        )
                      }
                      className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-500 px-2 text-[11px] font-semibold text-zinc-950 hover:bg-emerald-400"
                    >
                      <Download className="h-3 w-3" />
                      <span>PNG</span>
                    </button>
                    {onSendImageToVideoStudio && (
                      <button
                        type="button"
                        onClick={() =>
                          onSendImageToVideoStudio(
                            item.previewUrl,
                            item.prompt.slice(0, 40),
                            item.prompt,
                          )
                        }
                        className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-[11px] font-medium text-emerald-300 hover:bg-zinc-800"
                        title="Send to Reel Timeline"
                      >
                        <Film className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right: Mobile-First Collapsible Accordion Controls */}
      <div className="space-y-3 lg:col-span-5">
        {/* 1. 1-Click Creator Templates */}
        <AccordionSection
          title="1-Click Creator Templates"
          subtitle="YouTube Thumbnail · Reel Cover · Panchang · Quote"
          icon={<LayoutTemplate className="h-4 w-4" />}
          open={openAccordions.templates}
          onToggle={() => toggleAccordion('templates')}
        >
          <div className="grid grid-cols-2 gap-2">
            {CREATOR_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleApplyTemplate(tpl)}
                className="flex min-h-[48px] flex-col items-start justify-center rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-left transition-colors hover:border-emerald-500/50 hover:bg-zinc-900"
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="truncate text-xs font-semibold text-zinc-100">{tpl.label}</span>
                  <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                    {tpl.badge}
                  </span>
                </div>
                <span className="mt-0.5 truncate text-[10.5px] text-zinc-400">
                  3 text layers · Pro frame
                </span>
              </button>
            ))}
          </div>
        </AccordionSection>

        {/* 2. Zero-CORS AI Image Generator & Procedural Studio Backdrop */}
        <AccordionSection
          title="AI Image Generator & Backdrop"
          subtitle={
            cloudflareReady
              ? 'Cloudflare Workers AI + HF FLUX + Zero-CORS Fallback'
              : activeHfKey
                ? `HF FLUX (${activeHfKey.label}) + Zero-CORS Fallback`
                : 'Zero-CORS Pollinations + Procedural Studio Backdrops'
          }
          icon={<Sparkles className="h-4 w-4" />}
          open={openAccordions.generator}
          onToggle={() => toggleAccordion('generator')}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 whitespace-nowrap"
              >
                <ImagePlus className="h-3.5 w-3.5 text-emerald-400" />
                <span>Upload Photo</span>
              </button>
              {(sourceImg || directFallbackImgUrl) && (
                <button
                  type="button"
                  onClick={() => {
                    setSourceImg(null);
                    setDirectFallbackImgUrl(null);
                    setImageOriginLabel('Gradient canvas');
                  }}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-800 text-zinc-400 hover:text-rose-400"
                  title="Clear backdrop photo"
                  aria-label="Clear backdrop photo"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleUploadImage}
                className="hidden"
              />
            </div>

            {onNavigateKeys && !cloudflareReady && !activeHfKey && (
              <button
                type="button"
                onClick={onNavigateKeys}
                className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-emerald-300 hover:text-emerald-200"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Add CF / HF Key</span>
              </button>
            )}
          </div>

          {onLockImageModel && onUnlockImageModel && (
            <StickyModelLockBar
              category="image"
              lock={lockedImageModel}
              apiKeys={apiKeys}
              cloudflareConfig={cloudflareConfig}
              videoApiKeys={videoApiKeys}
              onLockModel={(opt) => {
                onLockImageModel(opt);
                if (imageEngine !== 'auto') handleChangeEngine('auto');
              }}
              onUnlockModel={() => {
                onUnlockImageModel();
                if (imageEngine !== 'auto') handleChangeEngine('auto');
              }}
              compact
            />
          )}

          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-zinc-400">
              Image Engine (Strict Image-Only Providers)
            </span>
            <select
              aria-label="Image generation engine"
              value={imageEngine}
              onChange={(e) => handleChangeEngine(e.target.value as ImageGenerationEngine)}
              className="min-h-[44px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
            >
              {IMAGE_ENGINE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          {/* Cloudflare Image-Only Model Selector */}
          {(imageEngine === 'cloudflare' || (imageEngine === 'auto' && cloudflareReady)) &&
            cloudflareConfig &&
            onChangeCloudflareModel && (
              <label className="block space-y-1">
                <span className="text-[11px] text-zinc-400">Cloudflare Workers AI Model</span>
                <select
                  aria-label="Select Cloudflare image model"
                  value={cloudflareConfig.modelId}
                  onChange={(e) => onChangeCloudflareModel(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 font-mono text-[11px] text-emerald-300 focus:border-emerald-500 focus:outline-none"
                >
                  {cfModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
            )}

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-400">Image Prompt</span>
              <button
                type="button"
                role="switch"
                aria-checked={hdPromptEnhance}
                onClick={() => setHdPromptEnhance((prev) => !prev)}
                className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 text-[11px] font-medium whitespace-nowrap ${
                  hdPromptEnhance
                    ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                <span>HD Enhance: {hdPromptEnhance ? 'ON' : 'OFF'}</span>
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Describe background (e.g. Vedic temple gold, cosmic nebula, studio desk)..."
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleGenerateAiImage()}
                disabled={loadingRemote || !promptInput.trim()}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-45 whitespace-nowrap"
              >
                {loadingRemote ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>{loadingRemote ? 'Generating' : 'Generate'}</span>
              </button>
            </div>
          </div>
        </AccordionSection>

        {/* 3. Multi-Text Layers (Up to 3 independent draggable layers) */}
        <AccordionSection
          title={`Multi-Text Layers (${enabledLayerCount}/3 Active)`}
          subtitle={`Editing: ${activeLayer.label} · Independent fonts, pill, shadow & drag`}
          icon={<Type className="h-4 w-4" />}
          open={openAccordions.typography}
          onToggle={() => toggleAccordion('typography')}
        >
          {/* Layer Selector Strip */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-zinc-950 p-1">
            {textLayers.map((layer) => {
              const isSelected = layer.id === activeLayer.id;
              return (
                <button
                  key={layer.id}
                  type="button"
                  onClick={() => setSelectedLayerId(layer.id)}
                  className={`flex min-h-[38px] items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                    isSelected
                      ? 'bg-emerald-500 text-zinc-950'
                      : layer.enabled
                        ? 'text-zinc-200 hover:bg-zinc-900'
                        : 'text-zinc-500 hover:bg-zinc-900'
                  }`}
                >
                  <span className="truncate">{layer.label.split(' ')[0]}</span>
                  {!layer.enabled && <EyeOff className="h-3 w-3 shrink-0 opacity-70" />}
                </button>
              );
            })}
          </div>

          {/* Enable / Disable Layer + Text Input */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={activeLayer.text}
              onChange={(e) => updateLayer(activeLayer.id, { text: e.target.value, enabled: true })}
              placeholder={`Enter ${activeLayer.label} text (हिन्दी / English)...`}
              className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => updateLayer(activeLayer.id, { enabled: !activeLayer.enabled })}
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                activeLayer.enabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-500'
              }`}
              title={activeLayer.enabled ? 'Hide this text layer' : 'Show this text layer'}
              aria-label={activeLayer.enabled ? 'Hide text layer' : 'Show text layer'}
            >
              {activeLayer.enabled ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-[11px] text-zinc-400">Layer Font Family</span>
              <select
                value={activeLayer.fontId}
                onChange={(e) =>
                  updateLayer(activeLayer.id, { fontId: e.target.value as FontFamilyId })
                }
                className="min-h-[42px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-zinc-400">Layer Fill Gradient</span>
              <select
                value={activeLayer.gradient}
                onChange={(e) =>
                  updateLayer(activeLayer.id, { gradient: e.target.value as GradientFillId })
                }
                className="min-h-[42px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
              >
                {TEXT_GRADIENT_PRESETS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Backdrop Pill + Quick Vertical Snap */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <span className="text-[11px] text-zinc-400">Pill Backdrop</span>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-zinc-950 p-1">
                {(['none', 'glass', 'solid'] as BackdropStyle[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => updateLayer(activeLayer.id, { backdropStyle: mode })}
                    className={`min-h-[36px] rounded-lg text-xs font-medium capitalize ${
                      activeLayer.backdropStyle === mode
                        ? 'bg-zinc-800 text-emerald-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] text-zinc-400">Quick Snap (or Touch Drag)</span>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-zinc-950 p-1">
                {(['top', 'center', 'bottom'] as TextPosition[]).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => handleSnapSelectedLayer(pos)}
                    className="min-h-[36px] rounded-lg text-xs font-medium capitalize text-zinc-300 hover:bg-zinc-800 hover:text-emerald-300"
                  >
                    {pos}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Color Swatches + Drop Shadow */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              {TEXT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => updateLayer(activeLayer.id, { color: c, gradient: 'solid' })}
                  style={{ backgroundColor: c }}
                  className={`h-8 w-8 rounded-full border-2 transition-transform ${
                    activeLayer.gradient === 'solid' && activeLayer.color === c
                      ? 'scale-110 border-emerald-400'
                      : 'border-zinc-700'
                  }`}
                  aria-label={`Layer color ${c}`}
                />
              ))}
            </div>
            <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-200">
              <input
                type="checkbox"
                checked={activeLayer.dropShadow}
                onChange={(e) => updateLayer(activeLayer.id, { dropShadow: e.target.checked })}
                className="h-4 w-4 accent-emerald-500"
              />
              <span>Drop Shadow</span>
            </label>
          </div>

          {/* Font Size + Outline Stroke */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <div className="flex justify-between text-xs text-zinc-400">
                <span>Font Size</span>
                <span className="font-mono tabular-nums">{activeLayer.fontSize}px</span>
              </div>
              <input
                type="range"
                min={16}
                max={120}
                value={activeLayer.fontSize}
                onChange={(e) => updateLayer(activeLayer.id, { fontSize: Number(e.target.value) })}
                className="w-full accent-emerald-500"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between text-xs text-zinc-400">
                <span>Outline Stroke</span>
                <span className="font-mono tabular-nums">{activeLayer.strokeWidth}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                value={activeLayer.strokeWidth}
                onChange={(e) =>
                  updateLayer(activeLayer.id, { strokeWidth: Number(e.target.value) })
                }
                className="w-full accent-emerald-500"
              />
            </label>
          </div>

          {activeLayer.strokeWidth > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-zinc-400">Outline Color:</span>
              {STROKE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => updateLayer(activeLayer.id, { strokeColor: c })}
                  style={{ backgroundColor: c }}
                  className={`h-6 w-6 rounded-full border-2 ${
                    activeLayer.strokeColor === c ? 'scale-110 border-emerald-400' : 'border-zinc-700'
                  }`}
                  aria-label={`Outline color ${c}`}
                />
              ))}
            </div>
          )}
        </AccordionSection>

        {/* 4. Pro Shape & Frame Overlays */}
        <AccordionSection
          title={`Shape & Frame Overlays (${activeFrameCount} Active)`}
          subtitle="Golden Double Frame · Neon Brackets · Glass Card · Vignette"
          icon={<Frame className="h-4 w-4" />}
          open={openAccordions.frames}
          onToggle={() => toggleAccordion('frames')}
        >
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                {
                  key: 'goldenDoubleFrame',
                  label: 'Golden Double Frame',
                  hint: 'Royal dual gold border',
                },
                {
                  key: 'neonCornerBrackets',
                  label: 'Neon Corner Brackets',
                  hint: 'Emerald viewfinder glow',
                },
                {
                  key: 'glassCardOverlay',
                  label: 'Glass Card Overlay',
                  hint: 'Frosted dark inner panel',
                },
                {
                  key: 'vignette',
                  label: 'Cinematic Vignette',
                  hint: 'Soft focal edge shade',
                },
              ] as const
            ).map((item) => {
              const isOn = frames[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFrames((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                  className={`flex min-h-[52px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
                    isOn
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <span className="text-xs font-semibold">{item.label}</span>
                  <span className="text-[10.5px] opacity-75">{item.hint}</span>
                </button>
              );
            })}
          </div>
        </AccordionSection>

        {/* 5. Add Logo / PNG Sticker Layer */}
        <AccordionSection
          title="Logo / PNG Sticker Layer"
          subtitle={stickerName ? `${stickerName} · Drag on canvas` : 'Add transparent logo or badge'}
          icon={<Sticker className="h-4 w-4" />}
          open={openAccordions.sticker}
          onToggle={() => toggleAccordion('sticker')}
        >
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => stickerInputRef.current?.click()}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 whitespace-nowrap"
            >
              <ImagePlus className="h-4 w-4" />
              <span>{stickerImg ? 'Replace Logo / Sticker' : 'Add Logo / PNG Sticker'}</span>
            </button>
            {stickerImg && (
              <button
                type="button"
                onClick={() => {
                  if (stickerObjectUrlRef.current?.startsWith('blob:')) {
                    URL.revokeObjectURL(stickerObjectUrlRef.current);
                    stickerObjectUrlRef.current = null;
                  }
                  setStickerImg(null);
                  setStickerName(null);
                }}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-rose-300 hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove</span>
              </button>
            )}
            <input
              ref={stickerInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadSticker}
              className="hidden"
            />
          </div>

          {stickerImg && (
            <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Scale</span>
                  <span className="font-mono tabular-nums">{stickerScale}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={70}
                  value={stickerScale}
                  onChange={(e) => setStickerScale(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Opacity</span>
                  <span className="font-mono tabular-nums">{stickerOpacity}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={stickerOpacity}
                  onChange={(e) => setStickerOpacity(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Radius</span>
                  <span className="font-mono tabular-nums">{stickerRadius}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={50}
                  value={stickerRadius}
                  onChange={(e) => setStickerRadius(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>
            </div>
          )}
        </AccordionSection>

        {/* 6. Backdrop & Image Filters */}
        <AccordionSection
          title="Backdrop & Image Filters"
          subtitle={`Brightness ${brightness}% · Contrast ${contrast}% · Zoom ${cropZoom}%`}
          icon={<Sliders className="h-4 w-4" />}
          open={openAccordions.filters}
          onToggle={() => toggleAccordion('filters')}
        >
          <div className="flex flex-wrap gap-1.5">
            {GRADIENT_PRESETS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGradientId(g.id)}
                className={`min-h-[38px] rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  gradientId === g.id
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="space-y-1">
              <div className="flex justify-between text-xs text-zinc-400">
                <span>Brightness</span>
                <span className="font-mono tabular-nums">{brightness}%</span>
              </div>
              <input
                type="range"
                min={40}
                max={160}
                value={brightness}
                onChange={(e) => setBrightness(Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between text-xs text-zinc-400">
                <span>Contrast</span>
                <span className="font-mono tabular-nums">{contrast}%</span>
              </div>
              <input
                type="range"
                min={50}
                max={180}
                value={contrast}
                onChange={(e) => setContrast(Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between text-xs text-zinc-400">
                <span>Blur</span>
                <span className="font-mono tabular-nums">{blur}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={16}
                value={blur}
                onChange={(e) => setBlur(Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between text-xs text-zinc-400">
                <span>Crop Zoom / Scrim</span>
                <span className="font-mono tabular-nums">
                  {cropZoom}% · {overlayOpacity}%
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  type="range"
                  min={100}
                  max={180}
                  value={cropZoom}
                  onChange={(e) => setCropZoom(Number(e.target.value))}
                  className="w-1/2 accent-emerald-500"
                  aria-label="Crop zoom"
                />
                <input
                  type="range"
                  min={0}
                  max={90}
                  value={overlayOpacity}
                  onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                  className="w-1/2 accent-emerald-500"
                  aria-label="Gradient overlay opacity"
                />
              </div>
            </label>
          </div>
        </AccordionSection>
      </div>

      {characterSheetModalOpen && (
        <CharacterDnaStudioModal
          open={characterSheetModalOpen}
          onClose={() => setCharacterSheetModalOpen(false)}
          initialTab="custom_2d_library"
          initialUploadMode="sheet"
        />
      )}
    </div>
  );
}
