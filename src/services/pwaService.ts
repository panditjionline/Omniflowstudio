import { registerSW } from 'virtual:pwa-register';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type PromptListener = (event: BeforeInstallPromptEvent | null) => void;

let capturedInstallPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<PromptListener>();
let bootstrapped = false;
let cachedEmblemPreviewUrl: string | null = null;

export function getCapturedInstallPrompt(): BeforeInstallPromptEvent | null {
  return capturedInstallPrompt;
}

export function clearCapturedInstallPrompt(): void {
  capturedInstallPrompt = null;
  promptListeners.forEach((listener) => listener(null));
}

export function subscribeInstallPrompt(listener: PromptListener): () => void {
  promptListeners.add(listener);
  return () => {
    promptListeners.delete(listener);
  };
}

/**
 * Programmatically renders the crisp emerald-blue "OmniFlow OS" app icon onto
 * an offscreen HTML5 Canvas and returns a PNG data URL.
 */
export function generateOmniFlowIconDataUrl(size: number, maskable = false): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const r = size;
    const drawRoundedRect = (
      x: number,
      y: number,
      w: number,
      h: number,
      radius: number,
    ) => {
      const rr = Math.min(radius, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.arcTo(x + w, y, x + w, y + h, rr);
      ctx.arcTo(x + w, y + h, x, y + h, rr);
      ctx.arcTo(x, y + h, x, y, rr);
      ctx.arcTo(x, y, x + w, y, rr);
      ctx.closePath();
    };

    // Full-bleed dark slate-navy backdrop (#090d16)
    const bgGrad = ctx.createLinearGradient(0, 0, r, r);
    bgGrad.addColorStop(0, '#0b1324');
    bgGrad.addColorStop(0.55, '#090d16');
    bgGrad.addColorStop(1, '#06191f');
    if (maskable) {
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, r, r);
    } else {
      drawRoundedRect(0, 0, r, r, r * 0.22);
      ctx.fillStyle = bgGrad;
      ctx.fill();
    }

    // Emerald-cyan ambient radial glow
    const glow = ctx.createRadialGradient(r * 0.5, r * 0.42, r * 0.04, r * 0.5, r * 0.48, r * 0.54);
    glow.addColorStop(0, 'rgba(16, 185, 129, 0.36)');
    glow.addColorStop(0.55, 'rgba(14, 165, 233, 0.16)');
    glow.addColorStop(1, 'rgba(9, 13, 22, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, r, r);

    const safeScale = maskable ? 0.78 : 0.94;
    ctx.save();
    ctx.translate(r / 2, r / 2);
    ctx.scale(safeScale, safeScale);

    // Subtle outer border frame for standard icons
    if (!maskable) {
      const frameStroke = ctx.createLinearGradient(-r * 0.42, -r * 0.42, r * 0.42, r * 0.42);
      frameStroke.addColorStop(0, 'rgba(52, 211, 153, 0.34)');
      frameStroke.addColorStop(0.5, 'rgba(34, 211, 238, 0.24)');
      frameStroke.addColorStop(1, 'rgba(59, 130, 246, 0.34)');
      drawRoundedRect(-r * 0.44, -r * 0.44, r * 0.88, r * 0.88, r * 0.18);
      ctx.strokeStyle = frameStroke;
      ctx.lineWidth = Math.max(2, r * 0.01);
      ctx.stroke();
    }

    // Emerald -> Cyan -> Blue OS orbital ring
    const ringGrad = ctx.createLinearGradient(-r * 0.34, -r * 0.34, r * 0.34, r * 0.34);
    ringGrad.addColorStop(0, '#34d399');
    ringGrad.addColorStop(0.5, '#22d3ee');
    ringGrad.addColorStop(1, '#3b82f6');
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.33, 0, Math.PI * 2);
    ctx.strokeStyle = ringGrad;
    ctx.lineWidth = r * 0.052;
    ctx.stroke();

    // 4 rounded OmniFlow OS tiles
    const tileSize = r * 0.156;
    const gap = r * 0.017;
    const tileRadius = r * 0.036;
    const tiles: Array<{ x: number; y: number; c1: string; c2: string }> = [
      { x: -tileSize - gap, y: -tileSize - gap, c1: '#34d399', c2: '#059669' },
      { x: gap, y: -tileSize - gap, c1: '#38bdf8', c2: '#2563eb' },
      { x: -tileSize - gap, y: gap, c1: '#2dd4bf', c2: '#0284c7' },
      { x: gap, y: gap, c1: '#60a5fa', c2: '#1d4ed8' },
    ];
    for (const tile of tiles) {
      const grad = ctx.createLinearGradient(
        tile.x,
        tile.y,
        tile.x + tileSize,
        tile.y + tileSize,
      );
      grad.addColorStop(0, tile.c1);
      grad.addColorStop(1, tile.c2);
      drawRoundedRect(tile.x, tile.y, tileSize, tileSize, tileRadius);
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // Accent emerald status orb on upper-right ring
    ctx.beginPath();
    ctx.arc(r * 0.235, -r * 0.235, r * 0.036, 0, Math.PI * 2);
    ctx.fillStyle = '#34d399';
    ctx.fill();

    ctx.restore();
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export function getOmniFlowEmblemPreview(): string | null {
  if (!cachedEmblemPreviewUrl) {
    cachedEmblemPreviewUrl = generateOmniFlowIconDataUrl(192, false);
  }
  return cachedEmblemPreviewUrl;
}

/**
 * Ensures crisp apple-touch-icon and manifest links are always attached.
 * Keeps the static HTTP /manifest.webmanifest intact for Chrome installability,
 * and falls back to a dynamic manifest with Canvas PNG icons only if absent.
 */
function ensurePwaIconsAndManifest(): void {
  if (typeof document === 'undefined') return;
  try {
    const icon180 = generateOmniFlowIconDataUrl(180, false);
    const icon192 = generateOmniFlowIconDataUrl(192, false);
    const icon512 = generateOmniFlowIconDataUrl(512, false);
    if (icon192) {
      cachedEmblemPreviewUrl = icon192;
    }

    // Ensure apple-touch-icon exists (using static PNG when present, or Canvas PNG fallback)
    let appleLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (!appleLink && icon180) {
      appleLink = document.createElement('link');
      appleLink.rel = 'apple-touch-icon';
      appleLink.sizes = '180x180';
      appleLink.href = icon180;
      document.head.appendChild(appleLink);
    }

    // Only inject a dynamic Blob manifest if VitePWA did not already link /manifest.webmanifest
    const existingManifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!existingManifest && icon192 && icon512) {
      const icon512Maskable = generateOmniFlowIconDataUrl(512, true) || icon512;
      const manifestData = {
        id: './',
        name: 'OmniFlow Studio',
        short_name: 'OmniFlow',
        description:
          '100% self-contained browser-native Desktop OS, AI coding studio, and media workspace.',
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        scope: './',
        theme_color: '#090d16',
        background_color: '#090d16',
        icons: [
          { src: icon192, sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: icon512, sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: icon512Maskable, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      };
      const blob = new Blob([JSON.stringify(manifestData)], {
        type: 'application/manifest+json',
      });
      const manifestUrl = URL.createObjectURL(blob);
      const link = document.createElement('link');
      link.rel = 'manifest';
      link.href = manifestUrl;
      document.head.appendChild(link);
    }
  } catch {
    // Never block app rendering if canvas/DOM APIs are restricted
  }
}

/**
 * Registers the Workbox/VitePWA Service Worker cleanly with graceful fallback
 * when running inside sandboxed preview iframes or restricted origins.
 */
function registerPwaServiceWorkerSafely(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  // In dev preview mode (where HMR is disabled), clean up any stale dev SW so old cached HTML cannot linger
  if (import.meta.env.DEV) {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        registrations.forEach((reg) => {
          void reg.unregister();
        });
      })
      .catch(() => {
        // Ignore in restricted iframe contexts
      });
    return;
  }

  // Service workers require HTTPS or localhost
  const isSecureContext =
    window.isSecureContext ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';
  if (!isSecureContext) return;

  try {
    registerSW({
      immediate: true,
      onRegisterError: () => {
        // Gracefully ignore registration errors in sandboxed preview iframes
      },
    });
  } catch {
    // Graceful fallback if registerSW throws in restricted iframe contexts
  }
}

export function initPwaBootstrap(): void {
  if (bootstrapped || typeof window === 'undefined') return;
  bootstrapped = true;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    capturedInstallPrompt = event as BeforeInstallPromptEvent;
    promptListeners.forEach((listener) => listener(capturedInstallPrompt));
  });

  window.addEventListener('appinstalled', () => {
    clearCapturedInstallPrompt();
  });

  ensurePwaIconsAndManifest();
  registerPwaServiceWorkerSafely();
}
