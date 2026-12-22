import JSZip from 'jszip';
import { VirtualFile } from '../types/studio';

export type WinAppId =
  | 'this_pc'
  | 'chrome'
  | 'app_store'
  | 'terminal'
  | 'notepad'
  | 'media_viewer'
  | 'task_manager'
  | 'settings'
  | 'calculator'
  | 'recycle_bin';

export type WinWallpaperId =
  | 'win11_blue_bloom'
  | 'win11_dark_bloom'
  | 'win10_hero_blue'
  | 'win11_sunset';

export interface WinFsNode {
  id: string;
  name: string;
  parentPath: string; // e.g., 'C:', 'C:/Desktop', 'C:/Downloads', 'C:/Documents'
  kind: 'file' | 'folder';
  content?: string;
  hasBinaryBlob?: boolean;
  mimeType?: string;
  sizeBytes?: number;
  updatedAt: number;
  deletedFrom?: string;
}

export interface WinBookmark {
  id: string;
  title: string;
  url: string;
}

export interface WinHistoryEntry {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
}

export const DEFAULT_OMNI_BRIDGE_URL = 'http://127.0.0.1:6080/omni.html';
export const DEFAULT_STANDARD_NOVNC_URL = 'http://127.0.0.1:6080/vnc.html';

export type RemoteEndpointPreset = 'omni_bridge' | 'standard_novnc';

export interface CloudPcProfile {
  id: string;
  name: string;
  url: string;
  password?: string;
  endpointPreset?: RemoteEndpointPreset;
  resolutionWidth?: number;
  resolutionHeight?: number;
  autoScale: boolean;
  providerTag?: string;
  createdAt: number;
}

export interface InstalledDesktopApp {
  id: string;
  name: string;
  icon: string;
  url: string;
  category: string;
  description?: string;
  launchTarget: 'browser' | 'x86_vm';
  installedAt: number;
}

export interface WindowsProfileData {
  username: string;
  pin: string; // '' if no PIN set, or 4 digits
  wallpaperId: WinWallpaperId;
  accentColor: string;
  touchModeEnabled: boolean;
  autoPopOsk: boolean;
  quickGuideDismissed: boolean;
  pinnedApps: WinAppId[];
  installedDesktopApps: InstalledDesktopApp[];
  files: WinFsNode[];
  recycleBin: WinFsNode[];
  bookmarks: WinBookmark[];
  browserHistory: WinHistoryEntry[];
  chromeProxyUrl?: string;
  chromeDesktopView?: boolean;
  notepadDrafts: Record<string, string>;
  cloudProfiles: CloudPcProfile[];
  activeCloudProfileId: string | null;
  createdAt: number;
  lastLoginAt: number;
}

export interface WindowsProfileSummary {
  username: string;
  hasPin: boolean;
  accentColor: string;
  lastLoginAt: number;
}

export interface BrowserStorageHealth {
  usedBytes: number;
  quotaBytes: number;
  percentUsed: number;
  isNearLimit: boolean;
}

export type CloudHealthStatus = 'unconfigured' | 'checking' | 'online' | 'sleeping';

// Iconic Windows 11 Blue Bloom layered SVG ribbon overlay encoded as a lightweight data URI
const WIN11_BLOOM_LIGHT_SVG = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900' preserveAspectRatio='xMidYMid slice'>
    <defs>
      <radialGradient id='bg' cx='50%' cy='48%' r='75%'>
        <stop offset='0%' stop-color='#d8eeff'/>
        <stop offset='45%' stop-color='#8ac4ff'/>
        <stop offset='100%' stop-color='#1e57b5'/>
      </radialGradient>
      <linearGradient id='p1' x1='0%' y1='0%' x2='100%' y2='100%'>
        <stop offset='0%' stop-color='#7dd3fc' stop-opacity='0.95'/>
        <stop offset='50%' stop-color='#2563eb' stop-opacity='0.92'/>
        <stop offset='100%' stop-color='#1e3a8a' stop-opacity='0.96'/>
      </linearGradient>
      <linearGradient id='p2' x1='100%' y1='0%' x2='0%' y2='100%'>
        <stop offset='0%' stop-color='#93c5fd' stop-opacity='0.95'/>
        <stop offset='48%' stop-color='#1d4ed8' stop-opacity='0.92'/>
        <stop offset='100%' stop-color='#172554' stop-opacity='0.95'/>
      </linearGradient>
      <linearGradient id='p3' x1='15%' y1='100%' x2='85%' y2='0%'>
        <stop offset='0%' stop-color='#0f172a' stop-opacity='0.82'/>
        <stop offset='55%' stop-color='#0284c7' stop-opacity='0.9'/>
        <stop offset='100%' stop-color='#bae6fd' stop-opacity='0.95'/>
      </linearGradient>
      <filter id='blur' x='-20%' y='-20%' width='140%' height='140%'>
        <feGaussianBlur stdDeviation='18'/>
      </filter>
    </defs>
    <rect width='1600' height='900' fill='url(#bg)'/>
    <g filter='url(#blur)' opacity='0.5'>
      <ellipse cx='820' cy='470' rx='540' ry='290' fill='#1d4ed8'/>
    </g>
    <path d='M360,640 C410,330 680,150 960,210 C1190,260 1280,470 1120,660 C950,830 570,790 360,640 Z' fill='url(#p2)'/>
    <path d='M480,590 C510,360 760,230 1040,300 C1240,350 1280,550 1070,690 C870,820 550,740 480,590 Z' fill='url(#p1)' opacity='0.94'/>
    <path d='M590,545 C650,350 910,275 1130,390 C1235,445 1215,610 1015,675 C830,735 615,670 590,545 Z' fill='url(#p3)' opacity='0.92'/>
    <path d='M675,515 C740,385 935,345 1085,435 C1155,478 1120,590 975,630 C835,668 690,605 675,515 Z' fill='#38bdf8' opacity='0.48'/>
  </svg>`,
)}")`;

const WIN11_BLOOM_DARK_SVG = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900' preserveAspectRatio='xMidYMid slice'>
    <defs>
      <radialGradient id='dbg' cx='50%' cy='48%' r='75%'>
        <stop offset='0%' stop-color='#0f2847'/>
        <stop offset='55%' stop-color='#071326'/>
        <stop offset='100%' stop-color='#030712'/>
      </radialGradient>
      <linearGradient id='dp1' x1='0%' y1='0%' x2='100%' y2='100%'>
        <stop offset='0%' stop-color='#38bdf8' stop-opacity='0.88'/>
        <stop offset='50%' stop-color='#1d4ed8' stop-opacity='0.9'/>
        <stop offset='100%' stop-color='#0f172a' stop-opacity='0.95'/>
      </linearGradient>
      <linearGradient id='dp2' x1='100%' y1='10%' x2='0%' y2='95%'>
        <stop offset='0%' stop-color='#60a5fa' stop-opacity='0.85'/>
        <stop offset='55%' stop-color='#1e3a8a' stop-opacity='0.92'/>
        <stop offset='100%' stop-color='#020617' stop-opacity='0.96'/>
      </linearGradient>
    </defs>
    <rect width='1600' height='900' fill='url(#dbg)'/>
    <path d='M350,650 C420,310 700,145 990,220 C1230,285 1290,500 1110,670 C920,835 540,795 350,650 Z' fill='url(#dp2)'/>
    <path d='M490,585 C530,355 785,235 1060,315 C1245,370 1265,565 1055,695 C855,815 545,725 490,585 Z' fill='url(#dp1)' opacity='0.92'/>
    <path d='M620,535 C690,375 935,315 1125,425 C1205,472 1175,605 990,655 C815,705 635,635 620,535 Z' fill='#0284c7' opacity='0.58'/>
  </svg>`,
)}")`;

const WIN10_HERO_SVG = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900' preserveAspectRatio='xMidYMid slice'>
    <defs>
      <linearGradient id='hbg' x1='0%' y1='0%' x2='100%' y2='100%'>
        <stop offset='0%' stop-color='#031126'/>
        <stop offset='45%' stop-color='#062756'/>
        <stop offset='100%' stop-color='#020916'/>
      </linearGradient>
      <linearGradient id='beam' x1='100%' y1='50%' x2='0%' y2='50%'>
        <stop offset='0%' stop-color='#38bdf8' stop-opacity='0.85'/>
        <stop offset='50%' stop-color='#0284c7' stop-opacity='0.35'/>
        <stop offset='100%' stop-color='#020617' stop-opacity='0'/>
      </linearGradient>
    </defs>
    <rect width='1600' height='900' fill='url(#hbg)'/>
    <polygon points='920,220 1560,70 1560,830 920,680' fill='url(#beam)' opacity='0.55'/>
    <polygon points='880,260 1160,190 1160,435 880,445' fill='#38bdf8' opacity='0.85'/>
    <polygon points='1180,185 1470,115 1470,430 1180,435' fill='#60a5fa' opacity='0.92'/>
    <polygon points='880,460 1160,468 1160,715 880,645' fill='#0ea5e9' opacity='0.82'/>
    <polygon points='1180,468 1470,475 1470,790 1180,720' fill='#38bdf8' opacity='0.88'/>
  </svg>`,
)}")`;

const WIN11_SUNSET_SVG = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900' preserveAspectRatio='xMidYMid slice'>
    <defs>
      <radialGradient id='sbg' cx='45%' cy='42%' r='75%'>
        <stop offset='0%' stop-color='#fda4af'/>
        <stop offset='42%' stop-color='#7c2d12'/>
        <stop offset='100%' stop-color='#1e1b4b'/>
      </radialGradient>
      <linearGradient id='sp1' x1='0%' y1='0%' x2='100%' y2='100%'>
        <stop offset='0%' stop-color='#fbbf24' stop-opacity='0.9'/>
        <stop offset='50%' stop-color='#f43f5e' stop-opacity='0.88'/>
        <stop offset='100%' stop-color='#4c1d95' stop-opacity='0.94'/>
      </linearGradient>
      <linearGradient id='sp2' x1='100%' y1='0%' x2='0%' y2='100%'>
        <stop offset='0%' stop-color='#fb923c' stop-opacity='0.85'/>
        <stop offset='55%' stop-color='#be123c' stop-opacity='0.9'/>
        <stop offset='100%' stop-color='#1e1b4b' stop-opacity='0.95'/>
      </linearGradient>
    </defs>
    <rect width='1600' height='900' fill='url(#sbg)'/>
    <path d='M360,640 C420,315 700,150 980,220 C1210,275 1290,485 1110,665 C935,830 555,785 360,640 Z' fill='url(#sp2)'/>
    <path d='M500,585 C540,360 790,235 1060,310 C1240,365 1265,560 1055,690 C860,810 550,730 500,585 Z' fill='url(#sp1)' opacity='0.92'/>
  </svg>`,
)}")`;

export const WIN_WALLPAPERS: Array<{
  id: WinWallpaperId;
  label: string;
  backgroundCss: string;
  previewCss: string;
}> = [
  {
    id: 'win11_blue_bloom',
    label: 'Windows 11 Blue Bloom',
    backgroundCss: `${WIN11_BLOOM_LIGHT_SVG} center / cover no-repeat, radial-gradient(ellipse at 50% 45%, #60a5fa 0%, #1e40af 55%, #0f172a 100%)`,
    previewCss: 'linear-gradient(135deg, #bae6fd 0%, #2563eb 52%, #172554 100%)',
  },
  {
    id: 'win11_dark_bloom',
    label: 'Windows 11 Dark Bloom',
    backgroundCss: `${WIN11_BLOOM_DARK_SVG} center / cover no-repeat, radial-gradient(ellipse at 50% 45%, #1d4ed8 0%, #091326 60%, #030712 100%)`,
    previewCss: 'linear-gradient(135deg, #38bdf8 0%, #1e3a8a 52%, #030712 100%)',
  },
  {
    id: 'win10_hero_blue',
    label: 'Windows 10 Hero Blue',
    backgroundCss: `${WIN10_HERO_SVG} center / cover no-repeat, linear-gradient(145deg, #062756 0%, #020916 100%)`,
    previewCss: 'linear-gradient(135deg, #031126 0%, #0284c7 58%, #60a5fa 100%)',
  },
  {
    id: 'win11_sunset',
    label: 'Windows 11 Sunset',
    backgroundCss: `${WIN11_SUNSET_SVG} center / cover no-repeat, linear-gradient(145deg, #7c2d12 0%, #1e1b4b 100%)`,
    previewCss: 'linear-gradient(135deg, #fbbf24 0%, #f43f5e 52%, #1e1b4b 100%)',
  },
];

export const WIN_ACCENT_COLORS = [
  { label: 'Windows Blue', value: '#0078d4' },
  { label: 'Fluent Sky', value: '#0ea5e9' },
  { label: 'Royal Violet', value: '#6366f1' },
  { label: 'Emerald', value: '#10b981' },
  { label: 'Amber', value: '#f59e0b' },
  { label: 'Rose', value: '#f43f5e' },
] as const;

const PROFILE_INDEX_KEY = 'omniflow_win_profiles_index_v1';
const SESSION_USER_KEY = 'omniflow_win_active_session_user_v1';
const IDB_NAME = 'omniflow_win_profiles_idb_v1';
const IDB_VERSION = 2;
const IDB_STORE_PROFILES = 'profiles';
const IDB_STORE_SNAPSHOTS = 'vm_snapshots';
const IDB_STORE_BLOBS = 'file_blobs';

export function sanitizeWindowsUsername(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  return cleaned || 'Guest_1001';
}

export function getIsolatedProfileKey(username: string): string {
  return `omniflow_win_profile_${sanitizeWindowsUsername(username).toLowerCase()}`;
}

export function generateRandomWindowsUsername(): string {
  const prefixes = ['Guest', 'User', 'Dev', 'Win', 'Surface', 'Creator'];
  const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}_${num}`;
}

export function getActiveSessionUsername(): string | null {
  try {
    const val = sessionStorage.getItem(SESSION_USER_KEY);
    return val ? sanitizeWindowsUsername(val) : null;
  } catch {
    return null;
  }
}

export function setActiveSessionUsername(username: string | null): void {
  try {
    if (!username) {
      sessionStorage.removeItem(SESSION_USER_KEY);
    } else {
      sessionStorage.setItem(SESSION_USER_KEY, sanitizeWindowsUsername(username));
    }
  } catch {
    // ignore storage restriction
  }
}

export function createDefaultProfile(username: string, pin = ''): WindowsProfileData {
  const cleanUser = sanitizeWindowsUsername(username);
  const now = Date.now();
  const profileKey = getIsolatedProfileKey(cleanUser);

  return {
    username: cleanUser,
    pin: pin.replace(/\D/g, '').slice(0, 4),
    wallpaperId: 'win11_blue_bloom',
    accentColor: '#0078d4',
    touchModeEnabled: true,
    autoPopOsk: false,
    quickGuideDismissed: true,
    pinnedApps: [
      'this_pc',
      'chrome',
      'terminal',
      'notepad',
      'media_viewer',
      'task_manager',
      'settings',
      'calculator',
      'recycle_bin',
    ],
    files: [
      {
        id: 'folder_desktop',
        name: 'Desktop',
        parentPath: 'C:',
        kind: 'folder',
        updatedAt: now,
      },
      {
        id: 'folder_downloads',
        name: 'Downloads',
        parentPath: 'C:',
        kind: 'folder',
        updatedAt: now,
      },
      {
        id: 'folder_documents',
        name: 'Documents',
        parentPath: 'C:',
        kind: 'folder',
        updatedAt: now,
      },
      {
        id: 'file_welcome',
        name: 'Welcome.txt',
        parentPath: 'C:/Desktop',
        kind: 'file',
        content: `OmniFlow Browser-Native Desktop OS\nZero-Setup · 100% Client-Side Persistent Storage\n\nIncluded Apps:\n- This PC: Persistent IndexedDB file manager (Upload, Download, ZIP export)\n- Desktop Chrome: 1366x768 PC scale + built-in search & smart embeds\n- Terminal: Linux shell + JavaScript + Python (built-in & WebAssembly)\n- Code / Text Editor: Edit C: and D: files with instant Save & Run\n- Media / PDF Viewer: View images, videos, audio, and PDFs offline\n- Calculator & x86 WebAssembly VM (v86)\n`,
        sizeBytes: 472,
        updatedAt: now,
      },
      {
        id: 'file_hello_py',
        name: 'hello.py',
        parentPath: 'C:/Desktop',
        kind: 'file',
        content: `# Run this in Terminal with: python hello.py\nname = "OmniFlow PC"\nprint(f"Hello from {name} (Zero-Server Python)!")\n\ntotal = 0\nfor i in range(1, 6):\n    total = total + i * i\n    print(f"Step {i}: square = {i * i}")\n\nprint(f"Sum of squares (1..5) = {total}")\n`,
        sizeBytes: 256,
        mimeType: 'text/x-python',
        updatedAt: now,
      },
      {
        id: 'file_demo_js',
        name: 'demo.js',
        parentPath: 'C:/Desktop',
        kind: 'file',
        content: `// Run this in Terminal with: node demo.js\nconst files = fs.readdirSync("C:/Desktop");\nconsole.log("OmniFlow Browser-Native JS Runtime");\nconsole.log("Desktop files:", files.join(", "));\nconst nums = [12, 24, 36, 48];\nconsole.log("Average:", nums.reduce((a, b) => a + b, 0) / nums.length);\n`,
        sizeBytes: 288,
        mimeType: 'application/javascript',
        updatedAt: now,
      },
      {
        id: 'file_poster_svg',
        name: 'OmniFlow-Poster.svg',
        parentPath: 'C:/Documents',
        kind: 'file',
        mimeType: 'image/svg+xml',
        content: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#091326"/><stop offset="55%" stop-color="#0d2b5c"/><stop offset="100%" stop-color="#064e3b"/></linearGradient><linearGradient id="accent" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#34d399"/><stop offset="50%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#60a5fa"/></linearGradient></defs><rect width="960" height="540" rx="28" fill="url(#bg)"/><circle cx="760" cy="140" r="180" fill="#38bdf8" opacity="0.14"/><circle cx="190" cy="430" r="160" fill="#10b981" opacity="0.14"/><rect x="72" y="88" width="128" height="128" rx="28" fill="#0f172a" stroke="url(#accent)" stroke-width="5"/><rect x="96" y="112" width="36" height="36" rx="8" fill="#34d399"/><rect x="140" y="112" width="36" height="36" rx="8" fill="#38bdf8"/><rect x="96" y="156" width="36" height="36" rx="8" fill="#2dd4bf"/><rect x="140" y="156" width="36" height="36" rx="8" fill="#60a5fa"/><text x="230" y="146" fill="#ffffff" font-family="system-ui,sans-serif" font-size="44" font-weight="700">OmniFlow Browser PC</text><text x="230" y="192" fill="#93c5fd" font-family="system-ui,sans-serif" font-size="22">100% Client-Side Desktop OS · Persistent IndexedDB Storage</text><rect x="72" y="264" width="816" height="2" fill="#38bdf8" opacity="0.3"/><text x="72" y="328" fill="#e2e8f0" font-family="system-ui,sans-serif" font-size="24">• Desktop Chrome (1366x768)   • JS / Python / Linux Terminal</text><text x="72" y="376" fill="#e2e8f0" font-family="system-ui,sans-serif" font-size="24">• IndexedDB File Manager      • Media &amp; PDF Viewer   • v86 x86 VM</text><text x="72" y="458" fill="#34d399" font-family="monospace" font-size="18">Zero Login · Zero Server Setup · Works Offline as a Standalone PWA</text></svg>`,
        sizeBytes: 1480,
        updatedAt: now,
      },
      {
        id: 'file_shortcuts',
        name: 'Shortcuts.md',
        parentPath: 'C:/Documents',
        kind: 'file',
        content: `# Windows 11 Touch & OSK Shortcuts\n\n- Ctrl + C : Copy\n- Ctrl + V : Paste\n- Ctrl + X : Cut\n- Ctrl + Z : Undo\n- Ctrl + S : Save inside Code/Text Editor\n- Ctrl + A : Select All\n- Win + R  : Open Run Dialog (cmd, notepad, calc, chrome, explorer, media)\n- Alt + Tab: Switch open windows\n- Alt + F4 : Close active window\n`,
        sizeBytes: 300,
        updatedAt: now,
      },
      {
        id: 'file_sample_json',
        name: 'workspace-config.json',
        parentPath: 'C:/Downloads',
        kind: 'file',
        content: JSON.stringify(
          {
            profile: cleanUser,
            namespace: profileKey,
            touchMode: true,
            selfContained: true,
            createdAt: new Date(now).toISOString(),
          },
          null,
          2,
        ),
        sizeBytes: 170,
        updatedAt: now,
      },
    ],
    recycleBin: [],
    bookmarks: [
      { id: 'bm_panditji', title: 'PanditJiOnline', url: 'https://www.panditjionline.online' },
      { id: 'bm_aistudio', title: 'AI Studio', url: 'https://aistudio.google.com' },
      { id: 'bm_github', title: 'GitHub', url: 'https://github.com' },
      { id: 'bm_wikipedia', title: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Main_Page' },
      { id: 'bm_youtube', title: 'YouTube', url: 'https://www.youtube.com' },
    ],
    browserHistory: [],
    chromeProxyUrl: '',
    chromeDesktopView: true,
    installedDesktopApps: [],
    notepadDrafts: {},
    cloudProfiles: [
      {
        id: 'cloud_local_pc',
        name: 'Local / Remote PC',
        url: DEFAULT_OMNI_BRIDGE_URL,
        password: '',
        endpointPreset: 'omni_bridge',
        resolutionWidth: 1280,
        resolutionHeight: 720,
        autoScale: true,
        providerTag: 'Omni Bridge (omni.html)',
        createdAt: now,
      },
    ],
    activeCloudProfileId: 'cloud_local_pc',
    createdAt: now,
    lastLoginAt: now,
  };
}

export function loadWindowsProfileIndex(): WindowsProfileSummary[] {
  try {
    const raw = localStorage.getItem(PROFILE_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is WindowsProfileSummary => Boolean(item && typeof item.username === 'string'))
      .sort((a, b) => (b.lastLoginAt || 0) - (a.lastLoginAt || 0));
  } catch {
    return [];
  }
}

function upsertProfileIndex(profile: WindowsProfileData): void {
  try {
    const list = loadWindowsProfileIndex().filter(
      (p) => p.username.toLowerCase() !== profile.username.toLowerCase(),
    );
    list.unshift({
      username: profile.username,
      hasPin: Boolean(profile.pin),
      accentColor: profile.accentColor,
      lastLoginAt: profile.lastLoginAt,
    });
    localStorage.setItem(PROFILE_INDEX_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    // ignore storage restriction
  }
}

export function loadIsolatedWindowsProfile(username: string): WindowsProfileData | null {
  const key = getIsolatedProfileKey(username);
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WindowsProfileData>;
    const defaults = createDefaultProfile(username, parsed.pin || '');
    const validWallpapers = new Set<string>(WIN_WALLPAPERS.map((w) => w.id));
    const legacyWallpaperMap: Record<string, WinWallpaperId> = {
      bloom_emerald: 'win11_blue_bloom',
      midnight_glass: 'win11_dark_bloom',
      aurora_slate: 'win10_hero_blue',
      sunset_dune: 'win11_sunset',
      carbon_grid: 'win11_dark_bloom',
    };
    const rawWp = String(parsed.wallpaperId || '');
    const resolvedWallpaper: WinWallpaperId = validWallpapers.has(rawWp)
      ? (rawWp as WinWallpaperId)
      : legacyWallpaperMap[rawWp] || 'win11_blue_bloom';

    const rawBookmarks =
      Array.isArray(parsed.bookmarks) && parsed.bookmarks.length > 0
        ? parsed.bookmarks
        : defaults.bookmarks;
    const migratedBookmarks = migrateLegacyBookmarks(rawBookmarks);

    return {
      ...defaults,
      ...parsed,
      wallpaperId: resolvedWallpaper,
      username: sanitizeWindowsUsername(parsed.username || username),
      touchModeEnabled:
        typeof parsed.touchModeEnabled === 'boolean' ? parsed.touchModeEnabled : true,
      autoPopOsk: typeof parsed.autoPopOsk === 'boolean' ? parsed.autoPopOsk : false,
      quickGuideDismissed:
        typeof parsed.quickGuideDismissed === 'boolean' ? parsed.quickGuideDismissed : false,
      files: Array.isArray(parsed.files) && parsed.files.length > 0 ? parsed.files : defaults.files,
      recycleBin: Array.isArray(parsed.recycleBin) ? parsed.recycleBin : [],
      bookmarks: migratedBookmarks,
      browserHistory: Array.isArray(parsed.browserHistory) ? parsed.browserHistory : [],
      chromeProxyUrl: typeof parsed.chromeProxyUrl === 'string' ? parsed.chromeProxyUrl : '',
      chromeDesktopView:
        typeof parsed.chromeDesktopView === 'boolean' ? parsed.chromeDesktopView : true,
      installedDesktopApps: Array.isArray(parsed.installedDesktopApps)
        ? parsed.installedDesktopApps.filter(
            (a): a is InstalledDesktopApp =>
              Boolean(a && typeof a.id === 'string' && typeof a.name === 'string'),
          )
        : [],
      notepadDrafts:
        parsed.notepadDrafts && typeof parsed.notepadDrafts === 'object'
          ? parsed.notepadDrafts
          : {},
      cloudProfiles: (() => {
        if (!Array.isArray(parsed.cloudProfiles) || parsed.cloudProfiles.length === 0) {
          return defaults.cloudProfiles;
        }
        const cleaned = parsed.cloudProfiles
          .filter((cp) => cp && cp.url?.trim())
          .map((cp) => ({
            ...cp,
            password: typeof cp.password === 'string' ? cp.password : '',
            endpointPreset:
              cp.endpointPreset ||
              (/\/omni\.html/i.test(cp.url) ? 'omni_bridge' : 'standard_novnc'),
            resolutionWidth:
              typeof cp.resolutionWidth === 'number' && cp.resolutionWidth >= 320
                ? cp.resolutionWidth
                : 1280,
            resolutionHeight:
              typeof cp.resolutionHeight === 'number' && cp.resolutionHeight >= 240
                ? cp.resolutionHeight
                : 720,
          }));
        if (cleaned.length === 0) {
          return defaults.cloudProfiles;
        }
        return cleaned;
      })(),
    };
  } catch {
    return null;
  }
}

function openWindowsIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_PROFILES)) {
          db.createObjectStore(IDB_STORE_PROFILES);
        }
        if (!db.objectStoreNames.contains(IDB_STORE_SNAPSHOTS)) {
          db.createObjectStore(IDB_STORE_SNAPSHOTS);
        }
        if (!db.objectStoreNames.contains(IDB_STORE_BLOBS)) {
          db.createObjectStore(IDB_STORE_BLOBS);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveFileBlobToIdb(
  username: string,
  nodeId: string,
  blob: Blob,
): Promise<boolean> {
  const db = await openWindowsIdb();
  if (!db) return false;
  const key = `${getIsolatedProfileKey(username)}_blob_${nodeId}`;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_BLOBS, 'readwrite');
      tx.objectStore(IDB_STORE_BLOBS).put(blob, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadFileBlobFromIdb(
  username: string,
  nodeId: string,
): Promise<Blob | null> {
  const db = await openWindowsIdb();
  if (!db) return null;
  const key = `${getIsolatedProfileKey(username)}_blob_${nodeId}`;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_BLOBS, 'readonly');
      const req = tx.objectStore(IDB_STORE_BLOBS).get(key);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteFileBlobFromIdb(
  username: string,
  nodeId: string,
): Promise<void> {
  const db = await openWindowsIdb();
  if (!db) return;
  const key = `${getIsolatedProfileKey(username)}_blob_${nodeId}`;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_BLOBS, 'readwrite');
      tx.objectStore(IDB_STORE_BLOBS).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Zero-login instant boot profile loader:
 * 1) Reuses active session profile if present.
 * 2) Reuses the most recent non-PIN local profile if one exists.
 * 3) Otherwise immediately creates and persists a ready-to-use "OmniFlow_PC" profile.
 */
export function getOrCreateInstantBootProfile(): WindowsProfileData {
  const activeUser = getActiveSessionUsername();
  if (activeUser) {
    const existing = loadIsolatedWindowsProfile(activeUser);
    if (existing) {
      return existing;
    }
  }

  const index = loadWindowsProfileIndex();
  const recentUnlocked = index.find((p) => !p.hasPin);
  if (recentUnlocked) {
    const loaded = loadIsolatedWindowsProfile(recentUnlocked.username);
    if (loaded) {
      const refreshed: WindowsProfileData = {
        ...loaded,
        lastLoginAt: Date.now(),
      };
      setActiveSessionUsername(refreshed.username);
      saveIsolatedWindowsProfile(refreshed);
      return refreshed;
    }
  }

  const fresh = createDefaultProfile('OmniFlow_PC', '');
  setActiveSessionUsername(fresh.username);
  saveIsolatedWindowsProfile(fresh);
  return fresh;
}

export function saveIsolatedWindowsProfile(profile: WindowsProfileData): void {
  const key = getIsolatedProfileKey(profile.username);
  const updated: WindowsProfileData = {
    ...profile,
    username: sanitizeWindowsUsername(profile.username),
  };
  try {
    localStorage.setItem(key, JSON.stringify(updated));
  } catch {
    // Fallback to IndexedDB when localStorage quota is tight
  }
  upsertProfileIndex(updated);

  void openWindowsIdb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE_PROFILES, 'readwrite');
      tx.objectStore(IDB_STORE_PROFILES).put(updated, key);
    } catch {
      // ignore idb write errors
    }
  });
}

export function migrateLegacyBookmarks(bookmarks: WinBookmark[]): WinBookmark[] {
  return bookmarks.map((bm) => {
    if (!bm || typeof bm.url !== 'string') return bm;
    const match = bm.url.trim().match(/^https?:\/\/(?:www\.)?panditjionline\.com(\/.*)?$/i);
    if (!match) return bm;
    const tail = match[1] && match[1] !== '/' ? match[1] : '';
    return {
      ...bm,
      url: `https://www.panditjionline.online${tail}`,
    };
  });
}

export async function loadIsolatedProfileFromIdbFallback(
  username: string,
): Promise<WindowsProfileData | null> {
  const local = loadIsolatedWindowsProfile(username);
  if (local) return local;
  const db = await openWindowsIdb();
  if (!db) return null;
  const key = getIsolatedProfileKey(username);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_PROFILES, 'readonly');
      const req = tx.objectStore(IDB_STORE_PROFILES).get(key);
      req.onsuccess = () => {
        const res = req.result as WindowsProfileData | undefined;
        if (!res) {
          resolve(null);
          return;
        }
        resolve({
          ...res,
          bookmarks: Array.isArray(res.bookmarks) ? migrateLegacyBookmarks(res.bookmarks) : [],
          chromeProxyUrl: typeof res.chromeProxyUrl === 'string' ? res.chromeProxyUrl : '',
          chromeDesktopView:
            typeof res.chromeDesktopView === 'boolean' ? res.chromeDesktopView : true,
        });
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveVmSnapshotToIdb(
  username: string,
  stateBuffer: ArrayBuffer,
): Promise<boolean> {
  const db = await openWindowsIdb();
  if (!db) return false;
  const key = `${getIsolatedProfileKey(username)}_v86_state`;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_SNAPSHOTS, 'readwrite');
      tx.objectStore(IDB_STORE_SNAPSHOTS).put(
        { buffer: stateBuffer, savedAt: Date.now(), bytes: stateBuffer.byteLength },
        key,
      );
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadVmSnapshotFromIdb(
  username: string,
): Promise<{ buffer: ArrayBuffer; savedAt: number; bytes: number } | null> {
  const db = await openWindowsIdb();
  if (!db) return null;
  const key = `${getIsolatedProfileKey(username)}_v86_state`;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_SNAPSHOTS, 'readonly');
      const req = tx.objectStore(IDB_STORE_SNAPSHOTS).get(key);
      req.onsuccess = () =>
        resolve(
          (req.result as { buffer: ArrayBuffer; savedAt: number; bytes: number }) || null,
        );
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Estimates browser storage quota usage (localStorage + IndexedDB via StorageManager)
 * so we can alert users cleanly above 80% before any QuotaExceededError crash happens.
 */
export async function estimateBrowserStorageHealth(): Promise<BrowserStorageHealth> {
  let localBytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      const v = localStorage.getItem(k) || '';
      localBytes += (k.length + v.length) * 2;
    }
  } catch {
    localBytes = 0;
  }

  const localQuotaFallback = 5 * 1024 * 1024; // 5 MB standard localStorage budget
  let usedBytes = localBytes;
  let quotaBytes = localQuotaFallback;

  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number' && typeof est.quota === 'number' && est.quota > 0) {
        const idbPct = (est.usage / est.quota) * 100;
        const lsPct = (localBytes / localQuotaFallback) * 100;
        // Report whichever budget is closer to filling up
        if (idbPct >= lsPct) {
          usedBytes = est.usage;
          quotaBytes = est.quota;
        }
      }
    }
  } catch {
    // keep localStorage estimate
  }

  const percentUsed = Math.min(100, Math.round((usedBytes / Math.max(1, quotaBytes)) * 100));
  return {
    usedBytes,
    quotaBytes,
    percentUsed,
    isNearLimit: percentUsed >= 80,
  };
}

/**
 * Safely trims temp caches (browser history, duplicate drafts, old recycle bin items)
 * without deleting the user's active files or bookmarks.
 */
export function cleanTempCacheInProfile(profile: WindowsProfileData): WindowsProfileData {
  return {
    ...profile,
    browserHistory: profile.browserHistory.slice(0, 8),
    notepadDrafts: {},
    recycleBin: [],
  };
}

/**
 * Exports the user's isolated Windows C: files, settings, and OmniFlow D: workspace as a .zip backup.
 */
export async function downloadIsolatedProfileBackupZip(
  profile: WindowsProfileData,
  workspaceFiles: VirtualFile[],
): Promise<void> {
  const zip = new JSZip();
  const cFolder = zip.folder('LocalDisk_C');
  for (const node of profile.files) {
    if (node.kind === 'file') {
      const sub = node.parentPath.replace(/^C:\/?/, '');
      const rel = sub ? `${sub}/${node.name}` : node.name;
      if (node.hasBinaryBlob) {
        const blob = await loadFileBlobFromIdb(profile.username, node.id);
        if (blob) {
          cFolder?.file(rel, blob);
          continue;
        }
      }
      cFolder?.file(rel, node.content || '');
    }
  }
  const dFolder = zip.folder('OmniFlowWorkspace_D');
  for (const f of workspaceFiles) {
    dFolder?.file(f.path, f.content);
  }
  zip.file(
    'profile-meta.json',
    JSON.stringify(
      {
        username: profile.username,
        namespace: getIsolatedProfileKey(profile.username),
        bookmarks: profile.bookmarks,
        cloudProfiles: profile.cloudProfiles,
        exportedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `omniflow-win-backup-${profile.username.toLowerCase()}-${Date.now()}.zip`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Non-blocking background health probe for Cloud Windows (noVNC / Guacamole / dockurr/windows).
 * Uses mode: 'no-cors' so reachable servers return an opaque response without throwing CORS errors.
 */
export async function probeCloudPcEndpoint(
  rawUrl: string,
): Promise<{ status: CloudHealthStatus; latencyMs?: number }> {
  const cleaned = rawUrl.trim();
  if (!cleaned || !/^https?:\/\//i.test(cleaned)) {
    return { status: 'unconfigured' };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 3500);
  const started = performance.now();

  try {
    await fetch(cleaned, {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    window.clearTimeout(timeout);
    return {
      status: 'online',
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
    };
  } catch {
    window.clearTimeout(timeout);
    return { status: 'sleeping' };
  }
}

export function deleteIsolatedWindowsProfile(username: string): void {
  const key = getIsolatedProfileKey(username);
  try {
    localStorage.removeItem(key);
    const list = loadWindowsProfileIndex().filter(
      (p) => p.username.toLowerCase() !== sanitizeWindowsUsername(username).toLowerCase(),
    );
    localStorage.setItem(PROFILE_INDEX_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
  void openWindowsIdb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction([IDB_STORE_PROFILES, IDB_STORE_SNAPSHOTS], 'readwrite');
      tx.objectStore(IDB_STORE_PROFILES).delete(key);
      tx.objectStore(IDB_STORE_SNAPSHOTS).delete(`${key}_v86_state`);
    } catch {
      // ignore
    }
  });
}
