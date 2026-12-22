import {
  Activity,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  FilePlus2,
  Film,
  Image as ImageIcon,
  Layers,
  Mic,
  MicOff,
  Move,
  Music,
  Pause,
  Pipette,
  Play,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Square,
  Upload,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import {
  ChangeEvent,
  FormEvent,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  buildLocalFallbackMotionHtml,
  generateMotionAnimationWithFallback,
  sanitizeAndWrapMotionHtml,
} from '../../services/llmClient';
import {
  buildCleanEmbedHtmlCss,
  CanvasHitBoxes,
  deriveSecondaryAccent,
  drawProMotionFrame,
  escapeHtml,
  extractDominantVibrantColor,
  ImageFitMode,
  isAdvancedPreset,
  MOTION_VFX_STYLES,
  MotionVfxStyle,
  rgbToHex,
  roundedRectPath,
  StudioMotionPresetId,
  wrapCanvasLines,
} from '../../services/motionCanvasEngine';
import {
  decodeCorsSafeImageAsset,
  KEN_BURNS_OPTIONS,
  LoadedSceneAsset,
  releaseLoadedSceneAssets,
  VIDEO_ASPECT_DIMENSIONS,
} from '../../services/mp4Renderer';
import { triggerFileDownload } from '../../services/storage';
import {
  ApiKeyEntry,
  KeyHealthStatus,
  VideoAspectRatio,
  VideoScene,
} from '../../types/studio';

interface MotionAnimationBuilderProps {
  apiKeys: ApiKeyEntry[];
  onKeyHealthUpdate: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  onSaveToWorkspace: (filename: string, content: string) => void;
  sharedAudioBlob?: Blob | null;
  sharedAudioLabel?: string | null;
}

interface StudioPresetMeta {
  id: StudioMotionPresetId;
  label: string;
  tag: string;
  category: 'pro' | 'ken_burns';
  description: string;
}

const PRO_MOTION_PRESETS: StudioPresetMeta[] = [
  {
    id: 'card_tilt_3d',
    label: '3D Card Tilt',
    tag: '3D Glass',
    category: 'pro',
    description: 'Smooth 3D perspective card tilt with sweeping specular sheen and dynamic shadow.',
  },
  {
    id: 'neon_pulse',
    label: 'Neon Border Pulse',
    tag: 'Cyber Glow',
    category: 'pro',
    description: 'Pulsing dual-tone neon border frame with orbiting highlight aura.',
  },
  {
    id: 'floating_levitation',
    label: 'Floating Levitation',
    tag: 'Smooth Hover',
    category: 'pro',
    description: 'Weightless vertical levitation with responsive dynamic floor shadow.',
  },
  {
    id: 'glitch_reveal',
    label: 'Glitch Reveal',
    tag: 'RGB Split',
    category: 'pro',
    description: 'Chromatic RGB channel split bursts, slice jitter, and CRT scanline sweep.',
  },
  {
    id: 'parallax_zoom',
    label: 'Parallax Zoom',
    tag: '2.5D Depth',
    category: 'pro',
    description: 'Multi-plane depth zoom with independent background, card, and title motion.',
  },
];

const ACCENT_PALETTES = [
  { id: 'emerald', label: 'Emerald', primary: '#10b981', secondary: '#34d399', glow: 'rgba(16,185,129,0.55)' },
  { id: 'cyan', label: 'Cyan', primary: '#06b6d4', secondary: '#38bdf8', glow: 'rgba(56,189,248,0.55)' },
  { id: 'amber', label: 'Gold', primary: '#f59e0b', secondary: '#fbbf24', glow: 'rgba(245,158,11,0.55)' },
  { id: 'rose', label: 'Neon Pink', primary: '#f43f5e', secondary: '#fb7185', glow: 'rgba(244,63,94,0.55)' },
  { id: 'violet', label: 'Violet', primary: '#8b5cf6', secondary: '#c084fc', glow: 'rgba(139,92,246,0.55)' },
] as const;

const MOTION_PRESETS: Array<{ id: string; title: string; html: string }> = [
  {
    id: 'kinetic',
    title: 'Kinetic Title Reveal',
    html: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    height: 100vh; overflow: hidden; background: #09090b; color: #f4f4f5;
    font-family: 'Poppins', system-ui, -apple-system, sans-serif;
    display: grid; place-items: center; padding: 24px;
  }
  .stage { text-align: center; max-width: 520px; }
  .line-mask { overflow: hidden; margin-bottom: 10px; }
  .word {
    display: inline-block; font-size: clamp(2rem, 8vw, 3.6rem); font-weight: 800;
    letter-spacing: -0.04em; transform: translateY(115%);
    animation: rise 0.85s cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }
  .accent { color: #34d399; animation-delay: 0.16s; }
  .sub {
    margin-top: 14px; font-size: 0.95rem; color: #a1a1aa; opacity: 0;
    transform: translateY(12px);
    animation: fadeUp 0.7s ease 0.48s forwards;
  }
  .bar {
    height: 2px; width: 0; background: #10b981; margin: 22px auto 0;
    animation: grow 0.9s cubic-bezier(0.16, 1, 0.3, 1) 0.55s forwards;
  }
  @keyframes rise { to { transform: translateY(0); } }
  @keyframes fadeUp { to { opacity: 1; transform: translateY(0); } }
  @keyframes grow { to { width: 120px; } }
</style>
</head>
<body>
  <div class="stage">
    <div class="line-mask"><span class="word">Ship Faster</span></div>
    <div class="line-mask"><span class="word accent">From Mobile.</span></div>
    <p class="sub">Zero backend · 60fps Motion Preview</p>
    <div class="bar"></div>
  </div>
</body>
</html>`,
  },
  {
    id: 'wave',
    title: 'Canvas Audio Wave',
    html: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; background: #09090b; }
  canvas { display: block; width: 100%; height: 100%; }
</style>
</head>
<body>
<canvas id="c"></canvas>
<script>
  const c = document.getElementById('c');
  const ctx = c.getContext('2d');
  let w, h, t = 0;
  function resize() { w = c.width = window.innerWidth; h = c.height = window.innerHeight; }
  window.addEventListener('resize', resize); resize();
  function draw() {
    ctx.fillStyle = 'rgba(9,9,11,0.22)';
    ctx.fillRect(0, 0, w, h);
    const waves = [
      { amp: 44, freq: 0.012, speed: 0.04, color: '#10b981' },
      { amp: 28, freq: 0.018, speed: -0.03, color: '#38bdf8' },
      { amp: 18, freq: 0.025, speed: 0.055, color: '#a1a1aa' }
    ];
    waves.forEach((wv) => {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 6) {
        const y = h / 2 + Math.sin(x * wv.freq + t * wv.speed) * wv.amp * Math.sin(x / w * Math.PI);
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = wv.color;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    });
    t += 1;
    requestAnimationFrame(draw);
  }
  draw();
</script>
</body>
</html>`,
  },
  {
    id: 'particles',
    title: 'Orbital Nodes',
    html: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; background: #09090b; }
  canvas { display: block; width: 100%; height: 100%; }
</style>
</head>
<body>
<canvas id="c"></canvas>
<script>
  const c = document.getElementById('c');
  const ctx = c.getContext('2d');
  let w, h;
  function resize() { w = c.width = window.innerWidth; h = c.height = window.innerHeight; }
  window.addEventListener('resize', resize); resize();
  const pts = Array.from({ length: 34 }, () => ({
    x: Math.random() * w, y: Math.random() * h,
    vx: (Math.random() - 0.5) * 1.1, vy: (Math.random() - 0.5) * 1.1
  }));
  function tick() {
    ctx.fillStyle = '#09090b'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      a.x += a.vx; a.y += a.vy;
      if (a.x < 0 || a.x > w) a.vx *= -1;
      if (a.y < 0 || a.y > h) a.vy *= -1;
      for (let j = i + 1; j < pts.length; j++) {
        const b = pts[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 130) {
          ctx.strokeStyle = 'rgba(16, 185, 129,' + (1 - d / 130) * 0.45 + ')';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
      ctx.fillStyle = '#34d399';
      ctx.beginPath(); ctx.arc(a.x, a.y, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    requestAnimationFrame(tick);
  }
  tick();
</script>
</body>
</html>`,
  },
];

// Core 60fps canvas rendering, color extraction, VFX, and HTML/CSS export live in ../../services/motionCanvasEngine.ts

function pickBestRecorderMime(): { mimeType: string; extension: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    } catch {
      // ignore unsupported
    }
  }
  return { mimeType: '', extension: 'webm' };
}

type IframeBgThemeId = 'default' | 'obsidian' | 'emerald' | 'cosmic' | 'vedic' | 'cyber';

const IFRAME_BG_THEMES: Array<{
  id: IframeBgThemeId;
  label: string;
  cssBg: string;
  canvasColors: [string, string, string];
}> = [
  {
    id: 'default',
    label: 'Original Theme',
    cssBg: '',
    canvasColors: ['#061614', '#10b981', '#38bdf8'],
  },
  {
    id: 'obsidian',
    label: 'Obsidian Noir',
    cssBg: 'radial-gradient(circle at 50% 35%, #18181b 0%, #050507 80%)',
    canvasColors: ['#18181b', '#a1a1aa', '#34d399'],
  },
  {
    id: 'emerald',
    label: 'Emerald Studio',
    cssBg: 'radial-gradient(circle at 30% 25%, #064e3b 0%, #050a0c 78%)',
    canvasColors: ['#064e3b', '#10b981', '#6ee7b7'],
  },
  {
    id: 'cosmic',
    label: 'Cosmic Indigo',
    cssBg: 'radial-gradient(circle at 30% 25%, #1e1b4b 0%, #050712 80%)',
    canvasColors: ['#1e1b4b', '#818cf8', '#38bdf8'],
  },
  {
    id: 'vedic',
    label: 'Vedic Gold',
    cssBg: 'radial-gradient(circle at 50% 30%, #451a03 0%, #09070a 80%)',
    canvasColors: ['#451a03', '#f59e0b', '#fde047'],
  },
  {
    id: 'cyber',
    label: 'Cyber Neon',
    cssBg: 'radial-gradient(circle at 30% 25%, #3b0764 0%, #070812 80%)',
    canvasColors: ['#3b0764', '#ec4899', '#38bdf8'],
  },
];

function pickWebmRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for (const m of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      // ignore unsupported
    }
  }
  return '';
}

/**
 * Strips markdown, auto-wraps fragments into a dark-mode centered HTML document,
 * and injects a lightweight real-time control bridge for Speed, Glow, Background Theme, and Font Size.
 */
function composeLiveIframeHtml(
  rawHtml: string,
  promptHint: string,
  controls: {
    speed: number;
    glowPct: number;
    bgTheme: IframeBgThemeId;
    fontScalePct: number;
  },
): string {
  const safeBase =
    sanitizeAndWrapMotionHtml(rawHtml, promptHint) ||
    buildLocalFallbackMotionHtml(promptHint || 'OmniFlow 60fps Motion');

  const theme = IFRAME_BG_THEMES.find((t) => t.id === controls.bgTheme) || IFRAME_BG_THEMES[0];
  const speed = Math.max(0.25, Math.min(3, controls.speed));
  const glow = Math.max(0, Math.min(2, controls.glowPct / 100));
  const fontScale = Math.max(0.7, Math.min(1.6, controls.fontScalePct / 100));

  const runtimePatch = `
<style id="omf-live-overrides">
  :root {
    --omf-speed: ${speed};
    --omf-glow: ${glow};
    --omf-font-scale: ${fontScale};
  }
  html { font-size: ${Math.round(fontScale * 100)}% !important; }
  ${theme.cssBg ? `html, body { background: ${theme.cssBg} !important; }` : ''}
  body > * {
    filter: drop-shadow(0 0 ${Math.round(14 * glow)}px rgba(52, 211, 153, ${Math.min(0.85, glow * 0.42).toFixed(2)}));
  }
</style>
<script id="omf-live-bridge">
(function() {
  function applyControls(cfg) {
    if (!cfg) return;
    var spd = Math.max(0.25, Math.min(3, Number(cfg.speed) || 1));
    var glow = Math.max(0, Math.min(2, (Number(cfg.glowPct) || 100) / 100));
    var fScale = Math.max(0.7, Math.min(1.6, (Number(cfg.fontScalePct) || 100) / 100));
    document.documentElement.style.setProperty('--omf-speed', String(spd));
    document.documentElement.style.setProperty('--omf-glow', String(glow));
    document.documentElement.style.setProperty('--omf-font-scale', String(fScale));
    document.documentElement.style.fontSize = Math.round(fScale * 100) + '%';
    var styleEl = document.getElementById('omf-live-overrides');
    if (styleEl) {
      styleEl.textContent =
        ':root { --omf-speed:' + spd + '; --omf-glow:' + glow + '; --omf-font-scale:' + fScale + '; } ' +
        'html { font-size: ' + Math.round(fScale * 100) + '% !important; } ' +
        (cfg.cssBg ? 'html, body { background: ' + cfg.cssBg + ' !important; } ' : '') +
        'body > * { filter: drop-shadow(0 0 ' + Math.round(14 * glow) + 'px rgba(52,211,153,' + Math.min(0.85, glow * 0.42).toFixed(2) + ')); }';
    }
    try {
      if (document.getAnimations) {
        document.getAnimations().forEach(function(a) { a.playbackRate = spd; });
      }
    } catch (e) {}
  }
  window.addEventListener('message', function(ev) {
    if (ev && ev.data && ev.data.type === 'OMF_MOTION_CONTROLS') {
      applyControls(ev.data.payload);
    }
  });
  window.addEventListener('load', function() {
    applyControls({ speed: ${speed}, glowPct: ${controls.glowPct}, fontScalePct: ${controls.fontScalePct}, cssBg: ${JSON.stringify(theme.cssBg)} });
  });
})();
</script>`;

  if (/<\/head>/i.test(safeBase)) {
    return safeBase.replace(/<\/head>/i, `${runtimePatch}\n</head>`);
  }
  if (/<\/body>/i.test(safeBase)) {
    return safeBase.replace(/<\/body>/i, `${runtimePatch}\n</body>`);
  }
  return `${safeBase}\n${runtimePatch}`;
}

function extractMotionTextFromHtml(html: string, fallbackPrompt: string): { title: string; subtitle: string } {
  const stripped = html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = (stripped || fallbackPrompt || 'OmniFlow 60fps Motion').split(/\s+/).filter(Boolean);
  return {
    title: words.slice(0, Math.min(5, words.length)).join(' ') || 'OmniFlow 60fps Motion',
    subtitle:
      words.length > 5
        ? words.slice(5, 13).join(' ')
        : 'Recorded at 60fps · OmniFlow Motion CSS Studio',
  };
}

export function MotionAnimationBuilder({
  apiKeys,
  onKeyHealthUpdate,
  onSaveToWorkspace,
  sharedAudioBlob,
  sharedAudioLabel,
}: MotionAnimationBuilderProps) {
  const [builderMode, setBuilderMode] = useState<'canvas_ken_burns' | 'css_html'>('canvas_ken_burns');

  // CSS/HTML AI Motion Generator state + Real-Time Interactive Pro Sliders
  const [motionHtml, setMotionHtml] = useState(MOTION_PRESETS[0].html);
  const [replayKey, setReplayKey] = useState(1);
  const [prompt, setPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [metaNotice, setMetaNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  // Live Interactive Motion CSS Controls (update iframe in real time without blank flash)
  const [iframeSpeed, setIframeSpeed] = useState(1.0);
  const [iframeGlowPct, setIframeGlowPct] = useState(100);
  const [iframeBgTheme, setIframeBgTheme] = useState<IframeBgThemeId>('default');
  const [iframeFontScalePct, setIframeFontScalePct] = useState(100);
  const [recordingCssWebm, setRecordingCssWebm] = useState(false);
  const [cssWebmProgress, setCssWebmProgress] = useState('');
  const [cssWebmClip, setCssWebmClip] = useState<{ url: string; sizeMb: string } | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const cssWebmUrlRef = useRef<string | undefined>(undefined);
  const cssWebmAbortRef = useRef<AbortController | null>(null);

  // 60fps Pro Canvas Motion & Dual Export state
  const [canvasAspect, setCanvasAspect] = useState<VideoAspectRatio>('9:16');
  const [motionPreset, setMotionPreset] = useState<StudioMotionPresetId>('card_tilt_3d');
  const [fitMode, setFitMode] = useState<ImageFitMode>('contain');
  const [cardScalePct, setCardScalePct] = useState(92);
  const [vfxStyle, setVfxStyle] = useState<MotionVfxStyle>('none');

  // Accent Glow: Auto (image dominant color) | 5 Swatches | Eyedropper / Custom Hex
  const [accentId, setAccentId] = useState<(typeof ACCENT_PALETTES)[number]['id']>('emerald');
  const [accentMode, setAccentMode] = useState<'auto' | 'palette' | 'custom'>('auto');
  const [autoAccent, setAutoAccent] = useState<{ primary: string; secondary: string } | null>(null);
  const [customAccentHex, setCustomAccentHex] = useState('#10B981');
  const [eyedropperActive, setEyedropperActive] = useState(false);
  const [assetNaturalDims, setAssetNaturalDims] = useState<{ w: number; h: number } | null>(null);

  // Direct On-Canvas Touch Manipulation (drag poster/text, pinch resize, double-tap inline edit)
  const [cardOffset, setCardOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [textOffset, setTextOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [textScale, setTextScale] = useState(1);
  const [inlineEditOpen, setInlineEditOpen] = useState(false);

  // Audio-Reactive Glow & Live Waveform (Voiceover, Upload, or Live Mic)
  const [audioSourceKind, setAudioSourceKind] = useState<'none' | 'voiceover' | 'upload' | 'mic'>('none');
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioLabel, setAudioLabel] = useState<string>('');
  const [audioObjectUrl, setAudioObjectUrl] = useState<string | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [showWaveform, setShowWaveform] = useState(false);

  const [targetFps, setTargetFps] = useState<60 | 30>(60);
  const [canvasTitle, setCanvasTitle] = useState('OmniFlow 60fps Motion');
  const [canvasSubtitle, setCanvasSubtitle] = useState('Pro 3D Tilt · Neon · Levitation · Clean CSS Export');
  const [durationSec, setDurationSec] = useState(5);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [activeImageUrl, setActiveImageUrl] = useState<string | undefined>(undefined);
  const [loadingAsset, setLoadingAsset] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [playTimeSec, setPlayTimeSec] = useState(0);
  const [exportingVideo, setExportingVideo] = useState(false);
  const [exportProgress, setExportProgress] = useState('');
  const [exportedVideo, setExportedVideo] = useState<{
    url: string;
    extension: 'mp4' | 'webm';
    sizeMb: string;
    fps: number;
  } | null>(null);
  const [canvasNotice, setCanvasNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedEmbed, setCopiedEmbed] = useState(false);
  const [savedEmbed, setSavedEmbed] = useState(false);

  // Collapsible mobile accordions
  const [openPresets, setOpenPresets] = useState(true);
  const [openMediaText, setOpenMediaText] = useState(true);
  const [openAudioVfx, setOpenAudioVfx] = useState(true);
  const [openEmbedCode, setOpenEmbedCode] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const assetMapRef = useRef<Map<string, LoadedSceneAsset>>(new Map());
  const playTimeRef = useRef(0);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const audioElRef = useRef<HTMLAudioElement>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const activeObjectUrlRef = useRef<string | undefined>(undefined);
  const exportedUrlRef = useRef<string | undefined>(undefined);
  const audioObjectUrlRef = useRef<string | null>(null);

  // Canvas hit-test & multi-touch pointer refs
  const hitBoxesRef = useRef<CanvasHitBoxes>({
    card: { x: 0, y: 0, w: 0, h: 0 },
    text: { x: 0, y: 0, w: 0, h: 0 },
  });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragStateRef = useRef<{
    target: 'card' | 'text' | null;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    pinchStartDist: number;
    pinchStartCardScale: number;
    pinchStartTextScale: number;
    moved: boolean;
  }>({
    target: null,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
    pinchStartDist: 0,
    pinchStartCardScale: 92,
    pinchStartTextScale: 1,
    moved: false,
  });
  const lastTapRef = useRef<{ time: number; target: 'card' | 'text' | null }>({
    time: 0,
    target: null,
  });

  // Web Audio API Analyser graph for Audio-Reactive Glow & Live Waveform
  const audioGraphRef = useRef<{
    ctx: AudioContext;
    analyser: AnalyserNode;
    mediaSource?: MediaElementAudioSourceNode;
    micSource?: MediaStreamAudioSourceNode;
    micStream?: MediaStream;
    bins: Uint8Array<ArrayBuffer>;
  } | null>(null);

  const dims = VIDEO_ASPECT_DIMENSIONS[canvasAspect];
  const activePalette = useMemo(
    () => ACCENT_PALETTES.find((p) => p.id === accentId) ?? ACCENT_PALETTES[0],
    [accentId],
  );

  const activeAccent = useMemo(() => {
    if (accentMode === 'auto' && autoAccent) {
      return autoAccent;
    }
    if (accentMode === 'custom') {
      return {
        primary: customAccentHex,
        secondary: deriveSecondaryAccent(customAccentHex),
      };
    }
    return {
      primary: activePalette.primary,
      secondary: activePalette.secondary,
    };
  }, [accentMode, autoAccent, customAccentHex, activePalette]);

  const hasTransformEdits =
    Math.abs(cardOffset.x) > 1 ||
    Math.abs(cardOffset.y) > 1 ||
    Math.abs(textOffset.x) > 1 ||
    Math.abs(textOffset.y) > 1 ||
    Math.abs(textScale - 1) > 0.02;

  const buildMotionScene = (): VideoScene => ({
    id: 'motion_canvas_scene',
    title: canvasTitle,
    subtitle: canvasSubtitle,
    durationSec,
    transition: isAdvancedPreset(motionPreset) ? 'zoom_in' : motionPreset,
    gradientId: 'emerald',
    imagePrompt: '',
    mediaKind: activeImageUrl ? 'image' : 'gradient',
    mediaUrl: activeImageUrl,
  });

  const cleanEmbedCode = useMemo(
    () =>
      buildCleanEmbedHtmlCss({
        preset: motionPreset,
        title: canvasTitle,
        subtitle: canvasSubtitle,
        aspect: canvasAspect,
        durationSec,
        accentPrimary: activeAccent.primary,
        accentSecondary: activeAccent.secondary,
        fitMode,
        cardScalePct,
        vfxStyle,
        showWaveform,
        imageUrl: activeImageUrl,
        naturalWidth: assetNaturalDims?.w,
        naturalHeight: assetNaturalDims?.h,
      }),
    [
      motionPreset,
      canvasTitle,
      canvasSubtitle,
      canvasAspect,
      durationSec,
      activeAccent.primary,
      activeAccent.secondary,
      fitMode,
      cardScalePct,
      vfxStyle,
      showWaveform,
      activeImageUrl,
      assetNaturalDims,
    ],
  );

  const ensureAudioGraph = () => {
    if (audioGraphRef.current) return audioGraphRef.current;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.78;
    const bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    audioGraphRef.current = { ctx, analyser, bins };
    return audioGraphRef.current;
  };

  const stopLiveMic = () => {
    const graph = audioGraphRef.current;
    if (!graph) return;
    if (graph.micSource) {
      try {
        graph.micSource.disconnect();
      } catch {
        // ignore disconnect
      }
      graph.micSource = undefined;
    }
    if (graph.micStream) {
      graph.micStream.getTracks().forEach((t) => t.stop());
      graph.micStream = undefined;
    }
  };

  const attachBlobAudio = (blob: Blob, label: string, kind: 'voiceover' | 'upload') => {
    stopLiveMic();
    if (audioObjectUrlRef.current) {
      URL.revokeObjectURL(audioObjectUrlRef.current);
      audioObjectUrlRef.current = null;
    }
    const url = URL.createObjectURL(blob);
    audioObjectUrlRef.current = url;
    setAudioBlob(blob);
    setAudioLabel(label);
    setAudioObjectUrl(url);
    setAudioSourceKind(kind);
    setShowWaveform(true);
    setAudioPlaying(false);
    setCanvasNotice({
      ok: true,
      text: `Audio connected (${label}) — press Play Audio for live audio-reactive glow & waveform.`,
    });
  };

  const handleToggleAudioPlayback = async () => {
    const el = audioElRef.current;
    if (!el || !audioObjectUrl) return;
    try {
      const graph = ensureAudioGraph();
      if (graph) {
        if (graph.ctx.state === 'suspended') await graph.ctx.resume();
        if (!graph.mediaSource) {
          graph.mediaSource = graph.ctx.createMediaElementSource(el);
          graph.mediaSource.connect(graph.analyser);
          graph.analyser.connect(graph.ctx.destination);
        }
      }
      if (el.paused) {
        await el.play();
        setAudioPlaying(true);
        setIsPlaying(true);
      } else {
        el.pause();
        setAudioPlaying(false);
      }
    } catch (err) {
      setCanvasNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to start audio playback.',
      });
    }
  };

  const handleUploadAudioFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    attachBlobAudio(file, file.name, 'upload');
    e.target.value = '';
  };

  const handleToggleLiveMic = async () => {
    if (audioSourceKind === 'mic') {
      stopLiveMic();
      setAudioSourceKind(audioBlob ? 'upload' : 'none');
      setCanvasNotice({ ok: true, text: 'Live microphone input stopped.' });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCanvasNotice({
        ok: false,
        text: 'Microphone access is unavailable in this browser.',
      });
      return;
    }
    try {
      if (audioElRef.current && !audioElRef.current.paused) {
        audioElRef.current.pause();
        setAudioPlaying(false);
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const graph = ensureAudioGraph();
      if (!graph) throw new Error('Web Audio API is unavailable.');
      if (graph.ctx.state === 'suspended') await graph.ctx.resume();
      stopLiveMic();
      const micSource = graph.ctx.createMediaStreamSource(stream);
      micSource.connect(graph.analyser);
      graph.micSource = micSource;
      graph.micStream = stream;
      setAudioSourceKind('mic');
      setAudioLabel('Live Microphone');
      setShowWaveform(true);
      setIsPlaying(true);
      setCanvasNotice({
        ok: true,
        text: 'Live Mic active — glow, VFX particles, and waveform react to your voice in real time.',
      });
    } catch (err) {
      setCanvasNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Microphone permission denied.',
      });
    }
  };

  const handleClearAudio = () => {
    stopLiveMic();
    if (audioElRef.current && !audioElRef.current.paused) {
      audioElRef.current.pause();
    }
    if (audioObjectUrlRef.current) {
      URL.revokeObjectURL(audioObjectUrlRef.current);
      audioObjectUrlRef.current = null;
    }
    setAudioPlaying(false);
    setAudioBlob(null);
    setAudioObjectUrl(null);
    setAudioLabel('');
    setAudioSourceKind('none');
  };

  const sampleLiveAudio = (): { audioLevel: number; waveformBins: Uint8Array | null } => {
    const graph = audioGraphRef.current;
    const active = audioSourceKind === 'mic' || audioPlaying;
    if (!graph || !active) {
      return { audioLevel: 0, waveformBins: null };
    }
    graph.analyser.getByteFrequencyData(graph.bins);
    let sumSq = 0;
    const len = graph.bins.length;
    for (let i = 0; i < len; i++) {
      const v = graph.bins[i] / 255;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, len));
    return {
      audioLevel: Math.min(1, rms * 1.65),
      waveformBins: graph.bins,
    };
  };

  // Load any uploaded/remote image with CORS-safe untainted loader & Auto-Match Dominant Color
  useEffect(() => {
    let cancelled = false;
    const prevMap = assetMapRef.current;
    if (!activeImageUrl) {
      assetMapRef.current = new Map();
      releaseLoadedSceneAssets(prevMap);
      setAutoAccent(null);
      setAssetNaturalDims(null);
      return;
    }

    setLoadingAsset(true);
    void decodeCorsSafeImageAsset('motion_canvas_scene', activeImageUrl).then((asset) => {
      if (cancelled) {
        if (asset) {
          const temp = new Map<string, LoadedSceneAsset>([['motion_canvas_scene', asset]]);
          releaseLoadedSceneAssets(temp);
        }
        return;
      }
      setLoadingAsset(false);
      const nextMap = new Map<string, LoadedSceneAsset>();
      if (asset) {
        nextMap.set('motion_canvas_scene', asset);
        const natW = asset.bitmap
          ? asset.bitmap.width
          : asset.image?.naturalWidth || asset.image?.width || 0;
        const natH = asset.bitmap
          ? asset.bitmap.height
          : asset.image?.naturalHeight || asset.image?.height || 0;
        if (natW > 0 && natH > 0) {
          setAssetNaturalDims({ w: natW, h: natH });
        }

        const extracted = extractDominantVibrantColor(asset);
        if (extracted) {
          setAutoAccent(extracted);
          setCustomAccentHex(extracted.primary);
          setAccentMode('auto');
        }

        setCanvasNotice({
          ok: true,
          text: extracted
            ? `Full image loaded (No Crop) · Auto-matched glow ${extracted.primary} (CORS-clean).`
            : 'Image loaded safely onto 60fps Canvas (CORS-clean · zero tainted export risk).',
        });
      } else {
        setCanvasNotice({
          ok: false,
          text: 'Remote URL blocked CORS — using animated studio backdrop instead.',
        });
      }
      const old = assetMapRef.current;
      assetMapRef.current = nextMap;
      releaseLoadedSceneAssets(old);
    });

    return () => {
      cancelled = true;
    };
  }, [activeImageUrl]);

  // Memory cleanup for all ObjectURLs and AudioContext on unmount
  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
      stopLiveMic();
      if (audioGraphRef.current) {
        void audioGraphRef.current.ctx.close().catch(() => undefined);
        audioGraphRef.current = null;
      }
      releaseLoadedSceneAssets(assetMapRef.current);
      if (activeObjectUrlRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
      if (exportedUrlRef.current) {
        URL.revokeObjectURL(exportedUrlRef.current);
      }
      if (audioObjectUrlRef.current) {
        URL.revokeObjectURL(audioObjectUrlRef.current);
      }
    };
  }, []);

  // Uncapped 60fps requestAnimationFrame live preview loop
  useEffect(() => {
    if (builderMode !== 'canvas_ken_burns') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const renderAt = (tSec: number) => {
      const currentAsset = assetMapRef.current.get('motion_canvas_scene');
      const { audioLevel, waveformBins } = sampleLiveAudio();
      drawProMotionFrame({
        ctx,
        preset: motionPreset,
        scene: buildMotionScene(),
        asset: currentAsset,
        width: dims.width,
        height: dims.height,
        timeSec: tSec,
        durationSec,
        accentPrimary: activeAccent.primary,
        accentSecondary: activeAccent.secondary,
        fitMode,
        cardScalePct,
        vfxStyle,
        cardOffsetX: cardOffset.x,
        cardOffsetY: cardOffset.y,
        textOffsetX: textOffset.x,
        textOffsetY: textOffset.y,
        textScale,
        audioLevel,
        waveformBins,
        showWaveform,
        hitBoxesOut: hitBoxesRef.current,
      });
    };

    if (!isPlaying) {
      renderAt(playTimeRef.current);
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();
    let lastUi = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      playTimeRef.current = (playTimeRef.current + dt) % Math.max(1, durationSec);

      renderAt(playTimeRef.current);

      if (now - lastUi >= 100) {
        lastUi = now;
        setPlayTimeSec(playTimeRef.current);
      }
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    builderMode,
    isPlaying,
    canvasAspect,
    motionPreset,
    activeAccent.primary,
    activeAccent.secondary,
    fitMode,
    cardScalePct,
    vfxStyle,
    cardOffset.x,
    cardOffset.y,
    textOffset.x,
    textOffset.y,
    textScale,
    showWaveform,
    audioSourceKind,
    audioPlaying,
    canvasTitle,
    canvasSubtitle,
    durationSec,
    activeImageUrl,
  ]);

  const toStageCoords = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { cx: 0, cy: 0 };
    const rect = canvas.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const cy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
    return { cx, cy };
  };

  const sampleCanvasPixelColor = (cx: number, cy: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const px = Math.max(0, Math.min(canvas.width - 1, Math.round(cx)));
    const py = Math.max(0, Math.min(canvas.height - 1, Math.round(cy)));
    try {
      const pixel = ctx.getImageData(px, py, 1, 1).data;
      const hex = rgbToHex(pixel[0], pixel[1], pixel[2]);
      setCustomAccentHex(hex);
      setAccentMode('custom');
      setEyedropperActive(false);
      setCanvasNotice({
        ok: true,
        text: `Picked exact glow color ${hex} from canvas.`,
      });
    } catch {
      setEyedropperActive(false);
      setCanvasNotice({
        ok: false,
        text: 'Could not sample pixel from canvas. Try selecting a color manually.',
      });
    }
  };

  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const { cx, cy } = toStageCoords(e);
    if (eyedropperActive) {
      e.preventDefault();
      sampleCanvasPixelColor(cx, cy);
      return;
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture edge cases
    }

    pointersRef.current.set(e.pointerId, { x: cx, y: cy });

    if (pointersRef.current.size === 1) {
      const { text, card } = hitBoxesRef.current;
      const pad = 20;
      const inText =
        text.w > 0 &&
        cx >= text.x - pad &&
        cx <= text.x + text.w + pad &&
        cy >= text.y - pad &&
        cy <= text.y + text.h + pad;
      const inCard =
        card.w > 0 &&
        cx >= card.x - pad &&
        cx <= card.x + card.w + pad &&
        cy >= card.y - pad &&
        cy <= card.y + card.h + pad;

      const target: 'text' | 'card' = inText ? 'text' : inCard ? 'card' : 'card';
      dragStateRef.current = {
        target,
        startX: cx,
        startY: cy,
        origX: target === 'text' ? textOffset.x : cardOffset.x,
        origY: target === 'text' ? textOffset.y : cardOffset.y,
        pinchStartDist: 0,
        pinchStartCardScale: cardScalePct,
        pinchStartTextScale: textScale,
        moved: false,
      };
    } else if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      dragStateRef.current.pinchStartDist = Math.max(12, dist);
      dragStateRef.current.pinchStartCardScale = cardScalePct;
      dragStateRef.current.pinchStartTextScale = textScale;
      dragStateRef.current.moved = true;
    }
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (eyedropperActive || !pointersRef.current.has(e.pointerId)) return;
    const { cx, cy } = toStageCoords(e);
    pointersRef.current.set(e.pointerId, { x: cx, y: cy });

    const state = dragStateRef.current;
    if (pointersRef.current.size >= 2 && state.pinchStartDist > 0) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const ratio = dist / state.pinchStartDist;
      if (state.target === 'text') {
        const nextTextScale = Math.max(0.7, Math.min(1.6, Number((state.pinchStartTextScale * ratio).toFixed(2))));
        setTextScale(nextTextScale);
      } else {
        const nextCardScale = Math.max(70, Math.min(110, Math.round(state.pinchStartCardScale * ratio)));
        setCardScalePct(nextCardScale);
      }
      return;
    }

    if (pointersRef.current.size === 1 && state.target) {
      const dx = cx - state.startX;
      const dy = cy - state.startY;
      if (Math.hypot(dx, dy) > 5) {
        state.moved = true;
      }
      if (!state.moved) return;

      const maxX = Math.round(dims.width * 0.45);
      const maxY = Math.round(dims.height * 0.45);
      const nx = Math.max(-maxX, Math.min(maxX, Math.round(state.origX + dx)));
      const ny = Math.max(-maxY, Math.min(maxY, Math.round(state.origY + dy)));

      if (state.target === 'text') {
        setTextOffset({ x: nx, y: ny });
      } else {
        setCardOffset({ x: nx, y: ny });
      }
    }
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (eyedropperActive) return;
    const state = dragStateRef.current;
    pointersRef.current.delete(e.pointerId);

    if (!state.moved && pointersRef.current.size === 0 && state.target === 'text') {
      const now = performance.now();
      if (lastTapRef.current.target === 'text' && now - lastTapRef.current.time < 340) {
        setInlineEditOpen(true);
        lastTapRef.current = { time: 0, target: null };
      } else {
        lastTapRef.current = { time: now, target: 'text' };
      }
    }

    if (pointersRef.current.size === 0) {
      dragStateRef.current.target = null;
      dragStateRef.current.pinchStartDist = 0;
    }
  };

  const handleResetCanvasTransforms = () => {
    setCardOffset({ x: 0, y: 0 });
    setTextOffset({ x: 0, y: 0 });
    setTextScale(1);
    setCardScalePct(92);
  };

  const handleUploadCanvasImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    if (activeObjectUrlRef.current?.startsWith('blob:')) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
    }
    const objUrl = URL.createObjectURL(file);
    activeObjectUrlRef.current = objUrl;
    setActiveImageUrl(objUrl);
    setImageUrlInput('');
    playTimeRef.current = 0;
    setPlayTimeSec(0);
    setIsPlaying(true);
    e.target.value = '';
  };

  const handleLoadRemoteImageUrl = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = imageUrlInput.trim();
    if (!cleaned) return;
    if (activeObjectUrlRef.current?.startsWith('blob:')) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = undefined;
    }
    setActiveImageUrl(cleaned);
    playTimeRef.current = 0;
    setPlayTimeSec(0);
    setIsPlaying(true);
  };

  const handleExportMotionVideo = async () => {
    if (exportingVideo) return;
    const picked = pickBestRecorderMime();
    if (!picked) {
      setCanvasNotice({
        ok: false,
        text: 'MediaRecorder is not supported in this browser. Use "Copy Clean HTML/CSS Code" instead.',
      });
      return;
    }

    setIsPlaying(false);
    if (audioElRef.current && !audioElRef.current.paused) {
      audioElRef.current.pause();
      setAudioPlaying(false);
    }
    setExportingVideo(true);
    setExportProgress(`Initializing ${targetFps}fps MediaRecorder...`);
    setCanvasNotice(null);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    let exportAudioCtx: AudioContext | null = null;
    let exportAudioSource: AudioBufferSourceNode | null = null;
    let exportAnalyser: AnalyserNode | null = null;
    let exportBins: Uint8Array<ArrayBuffer> | null = null;

    try {
      const offscreen = document.createElement('canvas');
      offscreen.width = dims.width;
      offscreen.height = dims.height;
      const ctx = offscreen.getContext('2d');
      if (!ctx) throw new Error('Could not initialize 2D canvas for recording.');

      const scene = buildMotionScene();
      const asset = assetMapRef.current.get('motion_canvas_scene');

      // Prepare muxed audio + AnalyserNode when a voiceover or audio file is attached
      const stream = offscreen.captureStream(targetFps);
      let hasMuxedAudio = false;
      if (audioBlob) {
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            exportAudioCtx = new AudioCtx();
            const arrayBuf = await audioBlob.arrayBuffer();
            const decoded = await exportAudioCtx.decodeAudioData(arrayBuf.slice(0));
            const dest = exportAudioCtx.createMediaStreamDestination();
            exportAnalyser = exportAudioCtx.createAnalyser();
            exportAnalyser.fftSize = 128;
            exportAnalyser.smoothingTimeConstant = 0.78;
            exportBins = new Uint8Array(new ArrayBuffer(exportAnalyser.frequencyBinCount));

            exportAudioSource = exportAudioCtx.createBufferSource();
            exportAudioSource.buffer = decoded;
            exportAudioSource.loop = decoded.duration < durationSec;
            exportAudioSource.connect(exportAnalyser);
            exportAnalyser.connect(dest);

            dest.stream.getAudioTracks().forEach((track) => {
              stream.addTrack(track);
            });
            hasMuxedAudio = true;
          }
        } catch {
          // Proceed with silent video export if audio decoding fails
        }
      }

      const sampleExportAudio = (): { audioLevel: number; waveformBins: Uint8Array | null } => {
        if (exportAnalyser && exportBins) {
          exportAnalyser.getByteFrequencyData(exportBins);
          let sumSq = 0;
          for (let i = 0; i < exportBins.length; i++) {
            const v = exportBins[i] / 255;
            sumSq += v * v;
          }
          return {
            audioLevel: Math.min(1, Math.sqrt(sumSq / Math.max(1, exportBins.length)) * 1.65),
            waveformBins: exportBins,
          };
        }
        return sampleLiveAudio();
      };

      // Draw frame 0 first so captureStream starts with valid pixels
      drawProMotionFrame({
        ctx,
        preset: motionPreset,
        scene,
        asset,
        width: dims.width,
        height: dims.height,
        timeSec: 0,
        durationSec,
        accentPrimary: activeAccent.primary,
        accentSecondary: activeAccent.secondary,
        fitMode,
        cardScalePct,
        vfxStyle,
        cardOffsetX: cardOffset.x,
        cardOffsetY: cardOffset.y,
        textOffsetX: textOffset.x,
        textOffsetY: textOffset.y,
        textScale,
        audioLevel: 0,
        waveformBins: null,
        showWaveform,
      });

      const chunks: BlobPart[] = [];
      const recorderOptions: MediaRecorderOptions = {
        videoBitsPerSecond: targetFps >= 60 ? 5_200_000 : 3_200_000,
      };
      if (picked.mimeType) recorderOptions.mimeType = picked.mimeType;

      const recorder = new MediaRecorder(stream, recorderOptions);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const recordingDone = new Promise<Blob>((resolve, reject) => {
        recorder.onerror = () => reject(new Error('MediaRecorder encoding failed.'));
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          if (controller.signal.aborted) {
            reject(new Error('Export cancelled.'));
            return;
          }
          const blob = new Blob(chunks, {
            type: picked.mimeType || (picked.extension === 'mp4' ? 'video/mp4' : 'video/webm'),
          });
          resolve(blob);
        };
      });

      recorder.start(200);
      if (exportAudioSource) {
        exportAudioSource.start(0);
      }

      const startMs = performance.now();
      const totalMs = Math.max(1000, durationSec * 1000);
      let lastStatusMs = 0;

      await new Promise<void>((resolve) => {
        const step = (now: number) => {
          if (controller.signal.aborted) {
            if (recorder.state !== 'inactive') recorder.stop();
            resolve();
            return;
          }
          const elapsedMs = now - startMs;
          const elapsedSec = Math.min(durationSec, elapsedMs / 1000);
          const { audioLevel, waveformBins } = sampleExportAudio();

          drawProMotionFrame({
            ctx,
            preset: motionPreset,
            scene,
            asset,
            width: dims.width,
            height: dims.height,
            timeSec: elapsedSec,
            durationSec,
            accentPrimary: activeAccent.primary,
            accentSecondary: activeAccent.secondary,
            fitMode,
            cardScalePct,
            vfxStyle,
            cardOffsetX: cardOffset.x,
            cardOffsetY: cardOffset.y,
            textOffsetX: textOffset.x,
            textOffsetY: textOffset.y,
            textScale,
            audioLevel,
            waveformBins,
            showWaveform,
          });

          if (now - lastStatusMs > 120) {
            lastStatusMs = now;
            const pct = Math.min(99, Math.round((elapsedMs / totalMs) * 100));
            setExportProgress(
              `Recording ${targetFps}fps${hasMuxedAudio ? ' + Audio' : ''} · ${pct}% (${elapsedSec.toFixed(1)}s / ${durationSec}s)`,
            );
          }

          if (elapsedMs >= totalMs) {
            if (recorder.state !== 'inactive') recorder.stop();
            resolve();
            return;
          }
          window.requestAnimationFrame(step);
        };
        window.requestAnimationFrame(step);
      });

      const blob = await recordingDone;
      if (exportedUrlRef.current) URL.revokeObjectURL(exportedUrlRef.current);
      const url = URL.createObjectURL(blob);
      exportedUrlRef.current = url;
      const sizeMb = (blob.size / (1024 * 1024)).toFixed(2);

      setExportedVideo({
        url,
        extension: picked.extension,
        sizeMb,
        fps: targetFps,
      });
      setCanvasNotice({
        ok: true,
        text: `Exported silky ${targetFps}fps .${picked.extension.toUpperCase()} (${sizeMb} MB${hasMuxedAudio ? ' · Audio Muxed' : ''}) · Zero tainted-canvas error.`,
      });
    } catch (err) {
      setCanvasNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Canvas video export failed.',
      });
    } finally {
      if (exportAudioSource) {
        try {
          exportAudioSource.stop();
        } catch {
          // already stopped
        }
      }
      if (exportAudioCtx) {
        void exportAudioCtx.close().catch(() => undefined);
      }
      setExportingVideo(false);
      exportAbortRef.current = null;
    }
  };

  const handleCopyEmbedHtmlCss = async () => {
    try {
      await navigator.clipboard.writeText(cleanEmbedCode);
    } catch {
      // ignore clipboard restrictions
    }
    setCopiedEmbed(true);
    setCanvasNotice({
      ok: true,
      text: 'Copied clean standalone HTML + CSS @keyframes code — paste directly into any website.',
    });
    window.setTimeout(() => setCopiedEmbed(false), 1800);
  };

  const handleSaveEmbedToWorkspace = () => {
    const filename = `motion-${motionPreset.replace(/_/g, '-')}.html`;
    const fullDoc = `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1.0" />\n<title>${escapeHtml(canvasTitle || 'OmniFlow Motion')}</title>\n<style>html,body{margin:0;min-height:100vh;background:#07090c;display:grid;place-items:center;}</style>\n</head>\n<body>\n${cleanEmbedCode}\n</body>\n</html>`;
    onSaveToWorkspace(filename, fullDoc);
    setSavedEmbed(true);
    window.setTimeout(() => setSavedEmbed(false), 1800);
  };

  const handleOpenInHtmlSandbox = () => {
    const fullDoc = `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1.0" />\n<style>html,body{margin:0;min-height:100vh;background:#07090c;display:grid;place-items:center;}</style>\n</head>\n<body>\n${cleanEmbedCode}\n</body>\n</html>`;
    setMotionHtml(fullDoc);
    setReplayKey((k) => k + 1);
    setShowCode(true);
    setBuilderMode('css_html');
    setMetaNotice(`Loaded clean 60fps CSS preset (${motionPreset}) into live sandbox`);
  };

  // Sanitized, auto-wrapped live HTML with initial control overrides (never shows black screen!)
  const liveIframeDoc = useMemo(
    () =>
      composeLiveIframeHtml(motionHtml, prompt, {
        speed: iframeSpeed,
        glowPct: iframeGlowPct,
        bgTheme: iframeBgTheme,
        fontScalePct: iframeFontScalePct,
      }),
    // Only rebuild srcDoc when base HTML or replayKey changes; slider changes stream live via postMessage
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [motionHtml, replayKey],
  );

  // Stream Speed, Glow Intensity, Background Theme, and Font Size live into the iframe with zero reload flicker
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const theme = IFRAME_BG_THEMES.find((t) => t.id === iframeBgTheme) || IFRAME_BG_THEMES[0];
    try {
      win.postMessage(
        {
          type: 'OMF_MOTION_CONTROLS',
          payload: {
            speed: iframeSpeed,
            glowPct: iframeGlowPct,
            fontScalePct: iframeFontScalePct,
            cssBg: theme.cssBg,
          },
        },
        '*',
      );
    } catch {
      // ignore cross-origin postMessage edge cases
    }
  }, [iframeSpeed, iframeGlowPct, iframeBgTheme, iframeFontScalePct, replayKey]);

  useEffect(() => {
    return () => {
      cssWebmAbortRef.current?.abort();
      if (cssWebmUrlRef.current) URL.revokeObjectURL(cssWebmUrlRef.current);
    };
  }, []);

  const buildDownloadableMotionHtml = () =>
    composeLiveIframeHtml(motionHtml, prompt, {
      speed: iframeSpeed,
      glowPct: iframeGlowPct,
      bgTheme: iframeBgTheme,
      fontScalePct: iframeFontScalePct,
    });

  const handleRecordCss60fpsWebm = async () => {
    if (recordingCssWebm) return;
    const mime = pickWebmRecorderMime();
    if (typeof MediaRecorder === 'undefined') {
      setErrorMsg('MediaRecorder is unavailable in this browser. Use 1-Click .html Download instead.');
      return;
    }

    setRecordingCssWebm(true);
    setErrorMsg(null);
    setCssWebmProgress('Starting 60fps WebM capture...');
    const controller = new AbortController();
    cssWebmAbortRef.current = controller;

    try {
      const recW = 1280;
      const recH = 720;
      const recDurationSec = 5;
      const offscreen = document.createElement('canvas');
      offscreen.width = recW;
      offscreen.height = recH;
      const ctx = offscreen.getContext('2d');
      if (!ctx) throw new Error('Could not initialize 2D canvas for 60fps WebM recording.');

      const theme = IFRAME_BG_THEMES.find((t) => t.id === iframeBgTheme) || IFRAME_BG_THEMES[0];
      const extracted = extractMotionTextFromHtml(motionHtml, prompt);
      const dots = Array.from({ length: 56 }, (_, i) => ({
        x: ((i * 197) % recW),
        y: ((i * 131) % recH),
        r: 2 + (i % 4) * 1.4,
        vx: ((i % 7) - 3) * 0.65,
        vy: -0.7 - (i % 5) * 0.45,
        c: i % 2 === 0 ? theme.canvasColors[1] : theme.canvasColors[2],
      }));

      const renderFrame = (elapsedSec: number) => {
        const t = elapsedSec * iframeSpeed;
        const glow = iframeGlowPct / 100;
        const fScale = iframeFontScalePct / 100;

        // Background Theme radial studio stage
        const bg = ctx.createRadialGradient(recW * 0.35, recH * 0.28, 30, recW * 0.5, recH * 0.5, recW * 0.8);
        bg.addColorStop(0, theme.canvasColors[0]);
        bg.addColorStop(1, '#050609');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, recW, recH);

        // Glowing 60fps particle field
        for (const p of dots) {
          const px = ((p.x + p.vx * t * 60) % recW + recW) % recW;
          const py = ((p.y + p.vy * t * 60) % recH + recH) % recH;
          ctx.save();
          ctx.shadowColor = p.c;
          ctx.shadowBlur = 18 * glow;
          ctx.fillStyle = p.c;
          ctx.globalAlpha = Math.min(0.95, 0.35 + 0.4 * glow);
          ctx.beginPath();
          ctx.arc(px, py, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Animated 3D tilted kinetic card
        const tau = (t / recDurationSec) * Math.PI * 2;
        const tiltX = Math.sin(tau) * 0.08;
        const tiltY = Math.cos(tau) * 0.06;
        const cardW = 760;
        const cardH = 390;

        ctx.save();
        ctx.translate(recW / 2, recH / 2 + Math.sin(tau) * 12);
        ctx.transform(1 - Math.abs(tiltX) * 0.4, tiltY * 0.35, tiltX * 0.45, 1, 0, 0);

        ctx.shadowColor = theme.canvasColors[1];
        ctx.shadowBlur = 38 * glow;
        roundedRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 28);
        const cardBg = ctx.createLinearGradient(-cardW / 2, -cardH / 2, cardW / 2, cardH / 2);
        cardBg.addColorStop(0, 'rgba(15, 23, 30, 0.9)');
        cardBg.addColorStop(1, 'rgba(9, 9, 11, 0.94)');
        ctx.fillStyle = cardBg;
        ctx.fill();

        ctx.lineWidth = 2.5;
        ctx.strokeStyle = theme.canvasColors[1];
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Typography scaled by Font Size slider
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const hSize = Math.round(54 * fScale);
        ctx.font = `800 ${hSize}px "Noto Sans Devanagari", "Poppins", sans-serif`;
        ctx.fillStyle = '#fafafa';
        ctx.shadowColor = theme.canvasColors[1];
        ctx.shadowBlur = 16 * glow;
        const hLines = wrapCanvasLines(ctx, extracted.title, cardW - 96, 2);
        hLines.forEach((line, idx) => {
          ctx.fillText(line, 0, -40 + idx * Math.round(hSize * 1.18), cardW - 96);
        });

        ctx.shadowBlur = 0;
        const sSize = Math.round(24 * fScale);
        ctx.font = `500 ${sSize}px "Noto Sans Devanagari", "Poppins", sans-serif`;
        ctx.fillStyle = 'rgba(226, 232, 240, 0.86)';
        ctx.fillText(extracted.subtitle, 0, 92, cardW - 110);

        // Breathing accent bar
        const barW = 90 + Math.sin(tau * 2) * 35;
        ctx.fillStyle = theme.canvasColors[2];
        roundedRectPath(ctx, -barW / 2, 134, barW, 5, 3);
        ctx.fill();
        ctx.restore();
      };

      renderFrame(0);
      const stream = offscreen.captureStream(60);
      const chunks: BlobPart[] = [];
      const opts: MediaRecorderOptions = { videoBitsPerSecond: 5_000_000 };
      if (mime) opts.mimeType = mime;

      const recorder = new MediaRecorder(stream, opts);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const done = new Promise<Blob>((resolve, reject) => {
        recorder.onerror = () => reject(new Error('60fps WebM MediaRecorder failed.'));
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          if (controller.signal.aborted) {
            reject(new Error('Recording cancelled.'));
            return;
          }
          resolve(new Blob(chunks, { type: mime || 'video/webm' }));
        };
      });

      recorder.start(200);
      const startMs = performance.now();
      const totalMs = recDurationSec * 1000;
      let lastUi = 0;

      await new Promise<void>((resolve) => {
        const tick = (now: number) => {
          if (controller.signal.aborted) {
            if (recorder.state !== 'inactive') recorder.stop();
            resolve();
            return;
          }
          const elapsedMs = now - startMs;
          renderFrame(Math.min(recDurationSec, elapsedMs / 1000));
          if (now - lastUi > 120) {
            lastUi = now;
            setCssWebmProgress(`Recording 60fps WebM · ${Math.min(99, Math.round((elapsedMs / totalMs) * 100))}%`);
          }
          if (elapsedMs >= totalMs) {
            if (recorder.state !== 'inactive') recorder.stop();
            resolve();
            return;
          }
          window.requestAnimationFrame(tick);
        };
        window.requestAnimationFrame(tick);
      });

      const blob = await done;
      if (cssWebmUrlRef.current) URL.revokeObjectURL(cssWebmUrlRef.current);
      const url = URL.createObjectURL(blob);
      cssWebmUrlRef.current = url;
      const sizeMb = (blob.size / (1024 * 1024)).toFixed(2);
      setCssWebmClip({ url, sizeMb });
      setMetaNotice(`Recorded 60fps WebM (${sizeMb} MB · 1280×720) — ready to download.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '60fps WebM recording failed.');
    } finally {
      setRecordingCssWebm(false);
      cssWebmAbortRef.current = null;
    }
  };

  const handleGenerateAiMotion = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = prompt.trim();
    if (!cleaned || generating) return;
    setGenerating(true);
    setErrorMsg(null);
    setMetaNotice(null);
    try {
      const res = await generateMotionAnimationWithFallback(
        cleaned,
        apiKeys,
        onKeyHealthUpdate,
      );
      const safeHtml =
        sanitizeAndWrapMotionHtml(res.html, cleaned) || buildLocalFallbackMotionHtml(cleaned);
      setMotionHtml(safeHtml);
      setReplayKey((k) => k + 1);
      setMetaNotice(
        res.isLocalFallback
          ? `Instant Local 60fps Engine (${res.latencyMs}ms) — offline/sandbox-safe 3D animation ready`
          : `Generated via ${res.usedLabel} · ${res.latencyMs}ms (markdown stripped & auto-wrapped)`,
      );
    } catch {
      const localHtml = buildLocalFallbackMotionHtml(cleaned);
      setMotionHtml(localHtml);
      setReplayKey((k) => k + 1);
      setMetaNotice('External AI unavailable — generated instant 60fps 3D Canvas animation locally.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(buildDownloadableMotionHtml());
    } catch {
      // ignore
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleSave = () => {
    onSaveToWorkspace('motion-scene.html', buildDownloadableMotionHtml());
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const activePresetInfo = PRO_MOTION_PRESETS.find((p) => p.id === motionPreset);

  return (
    <div className="space-y-5">
      {/* Mode Switcher: 60fps Pro Motion Studio vs AI Motion CSS/HTML */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-800 bg-zinc-900/45 p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setBuilderMode('canvas_ken_burns')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              builderMode === 'canvas_ken_burns'
                ? 'bg-emerald-500 text-zinc-950'
                : 'text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            <span>60fps Motion Studio &amp; Dual Export</span>
          </button>
          <button
            type="button"
            onClick={() => setBuilderMode('css_html')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              builderMode === 'css_html'
                ? 'bg-emerald-500 text-zinc-950'
                : 'text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>AI Motion CSS / HTML</span>
          </button>
        </div>
        <span className="px-2 font-mono text-[11px] text-emerald-400">
          {builderMode === 'canvas_ken_burns'
            ? `${targetFps}fps Live Canvas · Video + Clean HTML/CSS`
            : 'Sandboxed CSS / Canvas HTML'}
        </span>
      </div>

      {builderMode === 'canvas_ken_burns' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Live 60fps Canvas Stage + Dual Export Actions */}
          <div className="space-y-4 lg:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40 p-3.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                <span className="flex items-center gap-1.5 font-semibold text-zinc-200">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span>Live 60fps Canvas Stage</span>
                </span>
                <div className="flex items-center gap-2">
                  {hasTransformEdits && (
                    <button
                      type="button"
                      onClick={handleResetCanvasTransforms}
                      className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[11px] font-medium text-zinc-300 hover:border-emerald-500/50 hover:text-emerald-300"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset Pos</span>
                    </button>
                  )}
                  <span className="font-mono tabular-nums text-emerald-300">
                    {loadingAsset ? 'Loading CORS-safe...' : `${playTimeSec.toFixed(1)}s / ${durationSec}s`}
                  </span>
                </div>
              </div>

              {eyedropperActive && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-500/45 bg-amber-500/15 px-3 py-2 text-xs text-amber-200">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Pipette className="h-3.5 w-3.5 shrink-0" />
                    <span>Tap anywhere on the image below to sample its exact glow color</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setEyedropperActive(false)}
                    className="rounded-md bg-zinc-950/70 px-2 py-0.5 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-900"
                  >
                    Cancel
                  </button>
                </div>
              )}

              <div className="relative flex items-center justify-center rounded-xl bg-zinc-950 p-2">
                <canvas
                  ref={canvasRef}
                  width={dims.width}
                  height={dims.height}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerCancel={handleCanvasPointerUp}
                  onDoubleClick={() => {
                    if (!eyedropperActive) setInlineEditOpen(true);
                  }}
                  className={`touch-none select-none rounded-lg border bg-zinc-950 object-contain ${
                    eyedropperActive
                      ? 'cursor-crosshair border-amber-400/80 ring-2 ring-amber-400/30'
                      : 'cursor-grab border-zinc-800/80 active:cursor-grabbing'
                  } ${
                    canvasAspect === '9:16'
                      ? 'max-h-[370px] w-auto'
                      : canvasAspect === '1:1'
                        ? 'max-h-[310px] w-auto'
                        : 'w-full max-w-full'
                  }`}
                />

                {inlineEditOpen && (
                  <div className="absolute inset-x-3 bottom-3 z-20 space-y-2 rounded-xl border border-emerald-500/50 bg-zinc-950/95 p-3 shadow-2xl backdrop-blur-md">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-emerald-300">
                        Inline Text Overlay Editor
                      </span>
                      <button
                        type="button"
                        onClick={() => setInlineEditOpen(false)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-zinc-800 text-zinc-300 hover:text-white"
                        aria-label="Close inline editor"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={canvasTitle}
                      onChange={(e) => setCanvasTitle(e.target.value)}
                      placeholder="Title overlay..."
                      className="min-h-[36px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs font-semibold text-zinc-100 focus:border-emerald-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={canvasSubtitle}
                      onChange={(e) => setCanvasSubtitle(e.target.value)}
                      placeholder="Subtitle overlay..."
                      className="min-h-[36px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs text-zinc-200 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                <span className="inline-flex items-center gap-1">
                  <Move className="h-3 w-3 text-emerald-400/80" />
                  <span>Drag poster/text · Pinch to scale · Double-tap text to edit</span>
                </span>
              </div>

              <div className="mt-2.5 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsPlaying((v) => !v)}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-zinc-800 text-emerald-400 hover:bg-zinc-700"
                  aria-label={isPlaying ? 'Pause animation' : 'Play animation'}
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={durationSec}
                  step={0.05}
                  value={playTimeSec}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setIsPlaying(false);
                    playTimeRef.current = next;
                    setPlayTimeSec(next);
                  }}
                  className="flex-1 accent-emerald-500"
                />
              </div>

              {/* Hidden audio element wired to Web Audio AnalyserNode */}
              {audioObjectUrl && (
                <audio
                  ref={audioElRef}
                  src={audioObjectUrl}
                  loop
                  onEnded={() => setAudioPlaying(false)}
                  onPause={() => setAudioPlaying(false)}
                  onPlay={() => setAudioPlaying(true)}
                  className="hidden"
                />
              )}
            </div>

            {canvasNotice && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                  canvasNotice.ok
                    ? 'border-emerald-500/35 bg-emerald-950/25 text-emerald-200'
                    : 'border-rose-500/35 bg-rose-950/25 text-rose-200'
                }`}
              >
                {canvasNotice.text}
              </div>
            )}

            {/* Dual Export Card: 60fps Video Export + Copy Clean HTML/CSS Code */}
            <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-200">Dual Export</span>
                <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
                  {([60, 30] as const).map((fpsOption) => (
                    <button
                      key={fpsOption}
                      type="button"
                      onClick={() => setTargetFps(fpsOption)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        targetFps === fpsOption
                          ? 'bg-emerald-500 text-zinc-950'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {fpsOption === 60 ? '60 FPS (Pro)' : '30 FPS'}
                    </button>
                  ))}
                </div>
              </div>

              {exportingVideo ? (
                <div className="space-y-2.5">
                  <p className="font-mono text-xs text-emerald-300">{exportProgress}</p>
                  <button
                    type="button"
                    onClick={() => exportAbortRef.current?.abort()}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-rose-400"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>Cancel Recording</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => void handleExportMotionVideo()}
                    className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
                  >
                    <Film className="h-4 w-4 shrink-0" />
                    <span>Export {targetFps}fps Video ({durationSec}s)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyEmbedHtmlCss()}
                    className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-emerald-500/45 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25"
                  >
                    {copiedEmbed ? (
                      <>
                        <Check className="h-4 w-4 shrink-0" />
                        <span>HTML/CSS Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4 shrink-0" />
                        <span>Copy Clean HTML/CSS Code</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleSaveEmbedToWorkspace}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:border-zinc-700"
                >
                  {savedEmbed ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Saved to Files</span>
                    </>
                  ) : (
                    <>
                      <FilePlus2 className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Save HTML</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleOpenInHtmlSandbox}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:border-zinc-700"
                >
                  <Code2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Open in Sandbox</span>
                </button>
              </div>

              {exportedVideo && (
                <div className="space-y-2 border-t border-zinc-800 pt-3">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>Rendered Motion Clip</span>
                    <span className="font-mono text-emerald-300">
                      {exportedVideo.fps}fps · {exportedVideo.sizeMb} MB
                    </span>
                  </div>
                  <video
                    src={exportedVideo.url}
                    controls
                    playsInline
                    className="max-h-[220px] w-full rounded-xl border border-zinc-800 bg-black"
                  />
                  <a
                    href={exportedVideo.url}
                    download={`omniflow-${motionPreset}-${exportedVideo.fps}fps-${Date.now()}.${exportedVideo.extension}`}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                  >
                    <Download className="h-4 w-4" />
                    <span>Download {exportedVideo.fps}fps Video (.{exportedVideo.extension.toUpperCase()})</span>
                  </a>
                </div>
              )}
            </div>
          </div>

          {/* Right: Collapsible Mobile-Friendly Accordions */}
          <div className="space-y-3.5 lg:col-span-7">
            {/* Accordion 1: Pro Motion Presets & Accent */}
            <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40">
              <button
                type="button"
                onClick={() => setOpenPresets((v) => !v)}
                className="flex min-h-[48px] w-full items-center justify-between px-4 py-3 text-left hover:bg-zinc-900/70"
              >
                <span className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                  <Wand2 className="h-4 w-4 text-emerald-400" />
                  <span>1. Pro Motion Presets (60fps + CSS)</span>
                </span>
                {openPresets ? (
                  <ChevronUp className="h-4 w-4 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-400" />
                )}
              </button>

              {openPresets && (
                <div className="space-y-4 border-t border-zinc-800/80 p-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                        Advanced 3D &amp; Visual FX Presets
                      </span>
                      <span className="text-[11px] text-zinc-500">Video + Clean CSS</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {PRO_MOTION_PRESETS.map((preset) => {
                        const active = motionPreset === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setMotionPreset(preset.id);
                              playTimeRef.current = 0;
                              setIsPlaying(true);
                            }}
                            className={`flex min-h-[54px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
                              active
                                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                                : 'border-zinc-800 bg-zinc-950/80 text-zinc-200 hover:border-zinc-700'
                            }`}
                          >
                            <div className="flex w-full items-center justify-between gap-2">
                              <span className="text-xs font-semibold">{preset.label}</span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                  active
                                    ? 'bg-emerald-500/25 text-emerald-300'
                                    : 'bg-zinc-900 text-zinc-400'
                                }`}
                              >
                                {preset.tag}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {activePresetInfo && (
                      <p className="text-[11px] text-zinc-400">{activePresetInfo.description}</p>
                    )}
                  </div>

                  {/* Classic Ken Burns Presets */}
                  <div className="space-y-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Classic Ken Burns Camera Presets
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {KEN_BURNS_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setMotionPreset(opt.id);
                            playTimeRef.current = 0;
                            setIsPlaying(true);
                          }}
                          className={`min-h-[38px] rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                            motionPreset === opt.id
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Image Framing (Zero-Crop Full Image vs Fill Frame) & Card Scale */}
                  <div className="grid grid-cols-1 gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <span className="text-xs font-medium text-zinc-400">Image Framing</span>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setFitMode('contain')}
                          className={`min-h-[38px] rounded-lg border px-2 text-xs font-semibold transition-colors ${
                            fitMode === 'contain'
                              ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-300'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          Full Image (No Crop)
                        </button>
                        <button
                          type="button"
                          onClick={() => setFitMode('cover')}
                          className={`min-h-[38px] rounded-lg border px-2 text-xs font-semibold transition-colors ${
                            fitMode === 'cover'
                              ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-300'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          Fill Frame
                        </button>
                      </div>
                    </div>

                    <label className="block space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-zinc-400">
                        <span>Card Scale</span>
                        <span className="font-mono text-emerald-300">{cardScalePct}%</span>
                      </div>
                      <input
                        type="range"
                        min={70}
                        max={110}
                        step={1}
                        value={cardScalePct}
                        onChange={(e) => setCardScalePct(Number(e.target.value))}
                        className="mt-2 w-full accent-emerald-500"
                      />
                    </label>
                  </div>

                  {/* Accent Glow: Auto-Match + 5 Swatches + Pick from Image Eyedropper + Custom Hex */}
                  <div className="space-y-2 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-zinc-300">Accent Glow Color</span>
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-200">
                        <span
                          className="h-2.5 w-2.5 rounded-full border border-white/30"
                          style={{ backgroundColor: activeAccent.primary }}
                        />
                        <span>{activeAccent.primary.toUpperCase()}</span>
                        {accentMode === 'auto' && autoAccent && (
                          <span className="text-emerald-400">· Auto</span>
                        )}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Auto dominant color swatch */}
                      <button
                        type="button"
                        onClick={() => {
                          setAccentMode('auto');
                          setEyedropperActive(false);
                          const currentAsset = assetMapRef.current.get('motion_canvas_scene');
                          if (currentAsset) {
                            const extracted = extractDominantVibrantColor(currentAsset);
                            if (extracted) {
                              setAutoAccent(extracted);
                              setCustomAccentHex(extracted.primary);
                            }
                          }
                        }}
                        title="Auto-match dominant vibrant color from image"
                        className={`inline-flex h-8 items-center gap-1.5 rounded-lg border-2 px-2.5 text-[11px] font-semibold transition-all ${
                          accentMode === 'auto'
                            ? 'border-white bg-zinc-900 text-white'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-white/40"
                          style={{
                            background: autoAccent
                              ? autoAccent.primary
                              : 'conic-gradient(#10b981, #06b6d4, #8b5cf6, #f43f5e, #f59e0b, #10b981)',
                          }}
                        />
                        <span>Auto</span>
                      </button>

                      {/* 5 Built-in Glow Swatches */}
                      {ACCENT_PALETTES.map((pal) => (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() => {
                            setAccentId(pal.id);
                            setAccentMode('palette');
                            setEyedropperActive(false);
                          }}
                          title={pal.label}
                          className={`h-8 w-8 rounded-lg border-2 transition-transform ${
                            accentMode === 'palette' && accentId === pal.id
                              ? 'scale-105 border-white'
                              : 'border-zinc-800 opacity-80 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: pal.primary }}
                        />
                      ))}

                      {/* Interactive Tap-to-Pick Eyedropper */}
                      <button
                        type="button"
                        onClick={() => setEyedropperActive((v) => !v)}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                          eyedropperActive
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-emerald-500/50'
                        }`}
                      >
                        <Pipette className="h-3.5 w-3.5" />
                        <span>{eyedropperActive ? 'Tap Image...' : 'Pick from Image'}</span>
                      </button>

                      {/* Native Color Picker */}
                      <label
                        title="Custom Glow Color"
                        className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2 text-[11px] font-medium ${
                          accentMode === 'custom'
                            ? 'border-white bg-zinc-900 text-zinc-100'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <input
                          type="color"
                          value={activeAccent.primary}
                          onChange={(e) => {
                            setCustomAccentHex(e.target.value.toUpperCase());
                            setAccentMode('custom');
                            setEyedropperActive(false);
                          }}
                          className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                        />
                        <span>Custom</span>
                      </label>
                    </div>
                  </div>

                  {/* Aspect Ratio + Duration */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <span className="text-xs font-medium text-zinc-400">Canvas Aspect</span>
                      <div className="grid grid-cols-3 gap-1">
                        {(['9:16', '16:9', '1:1'] as VideoAspectRatio[]).map((ratio) => (
                          <button
                            key={ratio}
                            type="button"
                            onClick={() => setCanvasAspect(ratio)}
                            className={`min-h-[38px] rounded-lg border text-xs font-medium transition-colors ${
                              canvasAspect === ratio
                                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {ratio}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="block space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-zinc-400">
                        <span>Loop Duration</span>
                        <span className="font-mono text-zinc-200">{durationSec}s</span>
                      </div>
                      <input
                        type="range"
                        min={2}
                        max={12}
                        step={1}
                        value={durationSec}
                        onChange={(e) => setDurationSec(Number(e.target.value))}
                        className="mt-2 w-full accent-emerald-500"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Accordion 2: Scene Image & Text Overlay */}
            <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40">
              <button
                type="button"
                onClick={() => setOpenMediaText((v) => !v)}
                className="flex min-h-[48px] w-full items-center justify-between px-4 py-3 text-left hover:bg-zinc-900/70"
              >
                <span className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                  <ImageIcon className="h-4 w-4 text-emerald-400" />
                  <span>2. Scene Photo &amp; Text Overlay</span>
                </span>
                {openMediaText ? (
                  <ChevronUp className="h-4 w-4 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-400" />
                )}
              </button>

              {openMediaText && (
                <div className="space-y-4 border-t border-zinc-800/80 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-zinc-400">
                      Upload any photo or paste an HTTPS URL (auto CORS-safe Blob proxy)
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:border-emerald-500/50"
                      >
                        <Upload className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Upload Photo</span>
                      </button>
                      {activeImageUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            if (activeObjectUrlRef.current?.startsWith('blob:')) {
                              URL.revokeObjectURL(activeObjectUrlRef.current);
                              activeObjectUrlRef.current = undefined;
                            }
                            setActiveImageUrl(undefined);
                          }}
                          className="inline-flex min-h-[40px] items-center rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-400 hover:text-zinc-200"
                        >
                          Use Studio Backdrop
                        </button>
                      )}
                      <input
                        ref={imageInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleUploadCanvasImage}
                        className="hidden"
                      />
                    </div>
                  </div>

                  <form onSubmit={handleLoadRemoteImageUrl} className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="url"
                      value={imageUrlInput}
                      onChange={(e) => setImageUrlInput(e.target.value)}
                      placeholder="https://... (auto CORS-clean Blob loader)"
                      className="min-h-[44px] flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!imageUrlInput.trim() || loadingAsset}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-45 whitespace-nowrap"
                    >
                      Load Safely
                    </button>
                  </form>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-zinc-400">Title (Hindi / English)</span>
                      <input
                        type="text"
                        value={canvasTitle}
                        onChange={(e) => setCanvasTitle(e.target.value)}
                        className="min-h-[44px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-zinc-400">Subtitle Overlay</span>
                      <input
                        type="text"
                        value={canvasSubtitle}
                        onChange={(e) => setCanvasSubtitle(e.target.value)}
                        className="min-h-[44px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Accordion 3: Atmospheric 60fps VFX & Audio-Reactive Glow */}
            <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40">
              <button
                type="button"
                onClick={() => setOpenAudioVfx((v) => !v)}
                className="flex min-h-[48px] w-full items-center justify-between px-4 py-3 text-left hover:bg-zinc-900/70"
              >
                <span className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                  <span>3. Cinematic 60fps VFX &amp; Audio-Reactive Waveform</span>
                </span>
                {openAudioVfx ? (
                  <ChevronUp className="h-4 w-4 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-400" />
                )}
              </button>

              {openAudioVfx && (
                <div className="space-y-4 border-t border-zinc-800/80 p-4">
                  {/* VFX Style Selector */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                        VFX Style (60fps Procedural Layer)
                      </span>
                      <span className="text-[11px] text-zinc-500">Dual-Plane Depth</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {MOTION_VFX_STYLES.map((fx) => {
                        const active = vfxStyle === fx.id;
                        return (
                          <button
                            key={fx.id}
                            type="button"
                            onClick={() => setVfxStyle(fx.id)}
                            className={`min-h-[38px] rounded-xl border px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                              active
                                ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-200'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                            }`}
                          >
                            {fx.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Audio-Reactive Glow & Live Waveform Controls */}
                  <div className="space-y-2.5 rounded-xl border border-zinc-800/80 bg-zinc-950/65 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                        <Activity className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Audio-Reactive Glow &amp; Live Waveform</span>
                      </span>
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                        <input
                          type="checkbox"
                          checked={showWaveform}
                          onChange={(e) => setShowWaveform(e.target.checked)}
                          className="h-4 w-4 rounded accent-emerald-500"
                        />
                        <span>Show Waveform Bar</span>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {sharedAudioBlob && (
                        <button
                          type="button"
                          onClick={() =>
                            attachBlobAudio(
                              sharedAudioBlob,
                              sharedAudioLabel || 'ElevenLabs Voiceover',
                              'voiceover',
                            )
                          }
                          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                            audioSourceKind === 'voiceover'
                              ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                          }`}
                        >
                          <Music className="h-3.5 w-3.5" />
                          <span>Use Voiceover ({sharedAudioLabel || 'Ready'})</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => audioInputRef.current?.click()}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:border-emerald-500/50"
                      >
                        <Upload className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Upload Audio</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleLiveMic()}
                        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                          audioSourceKind === 'mic'
                            ? 'border-rose-500/60 bg-rose-500/20 text-rose-200'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-emerald-500/50'
                        }`}
                      >
                        {audioSourceKind === 'mic' ? (
                          <>
                            <MicOff className="h-3.5 w-3.5" />
                            <span>Stop Live Mic</span>
                          </>
                        ) : (
                          <>
                            <Mic className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Live Mic Reactive</span>
                          </>
                        )}
                      </button>

                      <input
                        ref={audioInputRef}
                        type="file"
                        accept="audio/*"
                        onChange={handleUploadAudioFile}
                        className="hidden"
                      />
                    </div>

                    {audioObjectUrl && audioSourceKind !== 'mic' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-emerald-300">
                            {audioLabel || 'Connected Audio Track'}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            Auto-muxed into 60fps Video Export with reactive glow &amp; waveform
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleToggleAudioPlayback()}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                          >
                            {audioPlaying ? (
                              <>
                                <Pause className="h-3.5 w-3.5" />
                                <span>Pause</span>
                              </>
                            ) : (
                              <>
                                <Play className="h-3.5 w-3.5 fill-current" />
                                <span>Play Audio</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={handleClearAudio}
                            className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-zinc-700 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                            aria-label="Remove audio track"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Accordion 4: Clean Embeddable HTML/CSS Inspector */}
            <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40">
              <button
                type="button"
                onClick={() => setOpenEmbedCode((v) => !v)}
                className="flex min-h-[48px] w-full items-center justify-between px-4 py-3 text-left hover:bg-zinc-900/70"
              >
                <span className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                  <Layers className="h-4 w-4 text-emerald-400" />
                  <span>4. Clean Embeddable HTML / CSS Code</span>
                </span>
                {openEmbedCode ? (
                  <ChevronUp className="h-4 w-4 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-400" />
                )}
              </button>

              {openEmbedCode && (
                <div className="space-y-3 border-t border-zinc-800/80 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-zinc-400">
                      Zero-dependency HTML + CSS <code className="text-emerald-300">@keyframes</code> ready for any site.
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        triggerFileDownload(
                          `omniflow-${motionPreset}.html`,
                          cleanEmbedCode,
                          'text/html;charset=utf-8',
                        )
                      }
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:border-emerald-500/50"
                    >
                      <Download className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Download .html</span>
                    </button>
                  </div>
                  <pre className="max-h-[260px] overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px] leading-5 text-zinc-300">
                    {cleanEmbedCode}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* AI Motion Generator Prompt Bar */}
          <form
            onSubmit={handleGenerateAiMotion}
            className="flex flex-col gap-2 sm:flex-row sm:items-center"
          >
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe a CSS, GSAP, or Canvas motion graphic (e.g. staggered emerald logo reveal)..."
              className="min-h-[44px] flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!prompt.trim() || generating}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-45 whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4" />
              <span>{generating ? 'Generating Motion...' : 'Generate with AI'}</span>
            </button>
          </form>

          {/* Preset Chips & Action Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {MOTION_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setMotionHtml(preset.html);
                    setReplayKey((k) => k + 1);
                    setMetaNotice(`Loaded preset: ${preset.title}`);
                    setErrorMsg(null);
                  }}
                  className="min-h-[36px] rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 whitespace-nowrap"
                >
                  {preset.title}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setReplayKey((k) => k + 1)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Replay</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCode((v) => !v)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap ${
                  showCode
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                <span>{showCode ? 'Hide Code' : 'Edit Code'}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
              >
                {savedNotice ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Saved</span>
                  </>
                ) : (
                  <>
                    <FilePlus2 className="h-3.5 w-3.5" />
                    <span>Save File</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerFileDownload(
                    `omniflow-motion-${Date.now()}.html`,
                    buildDownloadableMotionHtml(),
                    'text/html;charset=utf-8',
                  )
                }
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download .html</span>
              </button>
              {recordingCssWebm ? (
                <button
                  type="button"
                  onClick={() => cssWebmAbortRef.current?.abort()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-rose-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-rose-400 whitespace-nowrap"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>{cssWebmProgress || 'Stop Recording'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleRecordCss60fpsWebm()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 whitespace-nowrap"
                >
                  <Video className="h-3.5 w-3.5" />
                  <span>60fps WebM Record</span>
                </button>
              )}
            </div>
          </div>

          {/* Real-Time Live Interactive Motion Controls (Speed, Glow, Background Theme, Font Size) */}
          <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/45 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Sliders className="h-3.5 w-3.5 text-emerald-400" />
                <span>Live Real-Time Animation Controls</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setIframeSpeed(1.0);
                  setIframeGlowPct(100);
                  setIframeBgTheme('default');
                  setIframeFontScalePct(100);
                }}
                className="text-[11px] font-medium text-zinc-400 hover:text-emerald-300"
              >
                Reset Controls
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Speed</span>
                  <span className="font-mono tabular-nums text-emerald-300">
                    {iframeSpeed.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={3}
                  step={0.05}
                  value={iframeSpeed}
                  onChange={(e) => setIframeSpeed(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Glow Intensity</span>
                  <span className="font-mono tabular-nums text-emerald-300">{iframeGlowPct}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={200}
                  step={5}
                  value={iframeGlowPct}
                  onChange={(e) => setIframeGlowPct(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Font Size</span>
                  <span className="font-mono tabular-nums text-emerald-300">
                    {iframeFontScalePct}%
                  </span>
                </div>
                <input
                  type="range"
                  min={70}
                  max={160}
                  step={5}
                  value={iframeFontScalePct}
                  onChange={(e) => setIframeFontScalePct(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-zinc-400">Background Theme</span>
                <select
                  value={iframeBgTheme}
                  onChange={(e) => setIframeBgTheme(e.target.value as IframeBgThemeId)}
                  className="min-h-[36px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                >
                  {IFRAME_BG_THEMES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {metaNotice && <p className="font-mono text-xs text-emerald-400">{metaNotice}</p>}
          {errorMsg && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-950/25 px-3.5 py-2.5 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {cssWebmClip && (
            <div className="flex flex-col gap-2.5 rounded-2xl border border-emerald-500/35 bg-emerald-950/20 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <video
                  src={cssWebmClip.url}
                  controls
                  playsInline
                  className="h-20 w-36 rounded-lg border border-zinc-800 bg-black object-cover"
                />
                <div className="text-xs">
                  <div className="font-semibold text-emerald-300">60fps WebM Motion Clip Ready</div>
                  <div className="font-mono text-[11px] text-zinc-400">
                    1280×720 · 60fps · {cssWebmClip.sizeMb} MB
                  </div>
                </div>
              </div>
              <a
                href={cssWebmClip.url}
                download={`omniflow-motion-60fps-${Date.now()}.webm`}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                <span>Download 60fps .WEBM</span>
              </a>
            </div>
          )}

          {/* Motion Preview Stage + Optional Code Editor */}
          <div className={`grid gap-4 ${showCode ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'}`}>
            <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950">
              <iframe
                ref={iframeRef}
                key={replayKey}
                title="Studio Web Animation Preview"
                srcDoc={liveIframeDoc}
                sandbox="allow-scripts allow-modals"
                className="h-[340px] w-full border-0 bg-zinc-950 sm:h-[420px]"
              />
            </div>

            {showCode && (
              <div className="flex flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950">
                <div className="border-b border-zinc-800 bg-zinc-900/50 px-3.5 py-2 font-mono text-xs text-zinc-400">
                  motion-scene.html (auto-sanitizes markdown &amp; fragments)
                </div>
                <textarea
                  value={motionHtml}
                  onChange={(e) => setMotionHtml(e.target.value)}
                  spellCheck={false}
                  className="h-[340px] w-full resize-none overflow-auto whitespace-pre bg-zinc-950 p-3.5 font-mono text-xs leading-6 text-zinc-200 focus:outline-none sm:h-[384px]"
                />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
