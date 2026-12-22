import { LoadedSceneAsset } from './mp4Renderer';
import { VideoAspectRatio, VideoScene, VideoTransition } from '../types/studio';

export type AdvancedMotionPresetId =
  | 'card_tilt_3d'
  | 'neon_pulse'
  | 'floating_levitation'
  | 'glitch_reveal'
  | 'parallax_zoom';

export type StudioMotionPresetId = AdvancedMotionPresetId | VideoTransition;
export type ImageFitMode = 'contain' | 'cover';
export type MotionVfxStyle =
  | 'none'
  | 'golden_petals'
  | 'cosmic_nebula'
  | 'warm_light_leak'
  | 'film_grain'
  | 'neon_rain';

export interface MotionVfxMeta {
  id: MotionVfxStyle;
  label: string;
}

export const MOTION_VFX_STYLES: MotionVfxMeta[] = [
  { id: 'none', label: 'None' },
  { id: 'golden_petals', label: 'Golden Petals & Temple Spark' },
  { id: 'cosmic_nebula', label: 'Cosmic Nebula' },
  { id: 'warm_light_leak', label: 'Warm Light Leak' },
  { id: 'film_grain', label: 'Subtle Film Grain' },
  { id: 'neon_rain', label: 'Neon Rain' },
];

export interface CanvasHitBoxes {
  card: { x: number; y: number; w: number; h: number };
  text: { x: number; y: number; w: number; h: number };
}

export interface MotionRenderOptions {
  ctx: CanvasRenderingContext2D;
  preset: StudioMotionPresetId;
  scene: VideoScene;
  asset: LoadedSceneAsset | undefined;
  width: number;
  height: number;
  timeSec: number;
  durationSec: number;
  accentPrimary: string;
  accentSecondary: string;
  fitMode: ImageFitMode;
  cardScalePct: number; // 70..110
  vfxStyle: MotionVfxStyle;
  cardOffsetX?: number; // px in stage coords
  cardOffsetY?: number; // px in stage coords
  textOffsetX?: number; // px in stage coords
  textOffsetY?: number; // px in stage coords
  textScale?: number; // 0.7..1.6
  audioLevel?: number; // 0..1 normalized RMS/peak
  waveformBins?: Uint8Array | null;
  showWaveform?: boolean;
  hitBoxesOut?: CanvasHitBoxes;
}

export function isAdvancedPreset(id: StudioMotionPresetId): id is AdvancedMotionPresetId {
  return (
    id === 'card_tilt_3d' ||
    id === 'neon_pulse' ||
    id === 'floating_levitation' ||
    id === 'glitch_reveal' ||
    id === 'parallax_zoom'
  );
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const cleaned = hex.replace('#', '').trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 16, g: 185, b: 129 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

export function deriveSecondaryAccent(primaryHex: string): string {
  const { r, g, b } = hexToRgb(primaryHex);
  // Lighten and warm-shift slightly for crisp neon specular highlights
  const nr = Math.min(255, Math.round(r + (255 - r) * 0.36));
  const ng = Math.min(255, Math.round(g + (255 - g) * 0.36));
  const nb = Math.min(255, Math.round(b + (255 - b) * 0.36));
  return rgbToHex(nr, ng, nb);
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h * 60, s, l };
}

/**
 * Samples pixels on a 32x32 offscreen canvas (ignoring near-black & near-white),
 * extracts the dominant vibrant Hex color, and derives a matching secondary highlight.
 */
export function extractDominantVibrantColor(
  asset: LoadedSceneAsset | undefined,
): { primary: string; secondary: string } | null {
  const source = asset?.bitmap || asset?.image;
  if (!source) return null;

  try {
    const sampleSize = 32;
    const canvas = document.createElement('canvas');
    canvas.width = sampleSize;
    canvas.height = sampleSize;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(source, 0, 0, sampleSize, sampleSize);
    const data = ctx.getImageData(0, 0, sampleSize, sampleSize).data;

    interface HueBucket {
      weight: number;
      rSum: number;
      gSum: number;
      bSum: number;
    }
    const buckets: HueBucket[] = Array.from({ length: 24 }, () => ({
      weight: 0,
      rSum: 0,
      gSum: 0,
      bSum: 0,
    }));

    let fallbackR = 0;
    let fallbackG = 0;
    let fallbackB = 0;
    let fallbackCount = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 128) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      // Ignore near-black and near-white pixels
      if (maxC < 34 || minC > 224) continue;

      const { h, s, l } = rgbToHsl(r, g, b);
      if (l < 0.14 || l > 0.88) continue;

      fallbackR += r;
      fallbackG += g;
      fallbackB += b;
      fallbackCount += 1;

      // Favor vibrant, rich tones over desaturated greys
      if (s < 0.18) continue;
      const bucketIdx = Math.min(23, Math.floor((h % 360) / 15));
      const vibrancy = s * s * (1.15 - Math.abs(l - 0.52));
      const bkt = buckets[bucketIdx];
      bkt.weight += vibrancy;
      bkt.rSum += r * vibrancy;
      bkt.gSum += g * vibrancy;
      bkt.bSum += b * vibrancy;
    }

    let best: HueBucket | null = null;
    for (const bkt of buckets) {
      if (bkt.weight > 0 && (!best || bkt.weight > best.weight)) {
        best = bkt;
      }
    }

    let r = 16;
    let g = 185;
    let b = 129;

    if (best && best.weight > 0) {
      r = best.rSum / best.weight;
      g = best.gSum / best.weight;
      b = best.bSum / best.weight;
    } else if (fallbackCount > 0) {
      r = fallbackR / fallbackCount;
      g = fallbackG / fallbackCount;
      b = fallbackB / fallbackCount;
    } else {
      return null;
    }

    const primary = rgbToHex(r, g, b);
    return {
      primary,
      secondary: deriveSecondaryAccent(primary),
    };
  } catch {
    return null;
  }
}

export function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) break;
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function getAssetDimensions(asset: LoadedSceneAsset | undefined): {
  source: CanvasImageSource | null;
  srcW: number;
  srcH: number;
} {
  const source = asset?.bitmap || asset?.image || null;
  const srcW = asset?.bitmap
    ? asset.bitmap.width
    : asset?.image
      ? asset.image.naturalWidth || asset.image.width
      : 0;
  const srcH = asset?.bitmap
    ? asset.bitmap.height
    : asset?.image
      ? asset.image.naturalHeight || asset.image.height
      : 0;
  return { source, srcW, srcH };
}

/**
 * Dynamically matches inner card dimensions to the uploaded image's natural aspect ratio
 * in `contain` (Full Image / No Crop) mode, scaled smoothly by `cardScalePct` (70%..110%).
 */
function computeCardBox(
  stageW: number,
  stageH: number,
  asset: LoadedSceneAsset | undefined,
  fitMode: ImageFitMode,
  cardScalePct: number,
): { cardW: number; cardH: number } {
  const scaleFactor = Math.max(0.7, Math.min(1.1, cardScalePct / 100));
  const maxW = stageW * 0.82 * scaleFactor;
  const maxH = stageH * 0.78 * scaleFactor;

  const { srcW, srcH } = getAssetDimensions(asset);
  if (fitMode === 'contain' && srcW > 0 && srcH > 0) {
    const containScale = Math.min(maxW / srcW, maxH / srcH);
    return {
      cardW: Math.max(120, Math.round(srcW * containScale)),
      cardH: Math.max(120, Math.round(srcH * containScale)),
    };
  }

  return {
    cardW: Math.round(stageW * 0.78 * scaleFactor),
    cardH: Math.round(stageH * 0.72 * scaleFactor),
  };
}

/**
 * Draws the uploaded image using Math.min (`contain`) by default so tall 9:16 posters
 * never get cropped at the top or bottom, or Math.max (`cover`) when Fill Frame is selected.
 */
function drawFittedImage(
  ctx: CanvasRenderingContext2D,
  asset: LoadedSceneAsset | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  accentPrimary: string,
  accentSecondary: string,
  fitMode: ImageFitMode,
  zoom = 1,
  panX = 0,
  panY = 0,
) {
  const { source, srcW, srcH } = getAssetDimensions(asset);

  if (source && srcW > 0 && srcH > 0) {
    if (fitMode === 'contain') {
      // Rich dark backdrop behind any letterbox space
      ctx.fillStyle = '#07090c';
      ctx.fillRect(x, y, w, h);

      const containScale = Math.min(w / srcW, h / srcH) * zoom;
      const drawW = srcW * containScale;
      const drawH = srcH * containScale;
      const dx = x + (w - drawW) / 2 + panX;
      const dy = y + (h - drawH) / 2 + panY;
      ctx.drawImage(source, dx, dy, drawW, drawH);
      return;
    }

    const coverScale = Math.max(w / srcW, h / srcH) * zoom;
    const drawW = srcW * coverScale;
    const drawH = srcH * coverScale;
    const dx = x + (w - drawW) / 2 + panX;
    const dy = y + (h - drawH) / 2 + panY;
    ctx.drawImage(source, dx, dy, drawW, drawH);
    return;
  }

  // Crisp studio gradient artwork when no photo is loaded
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, '#09151a');
  grad.addColorStop(0.5, '#0f242c');
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  const orb1 = ctx.createRadialGradient(
    x + w * 0.25 + panX,
    y + h * 0.25 + panY,
    w * 0.04,
    x + w * 0.25 + panX,
    y + h * 0.25 + panY,
    w * 0.65,
  );
  orb1.addColorStop(0, hexWithAlpha(accentPrimary, 0.42));
  orb1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(x, y, w, h);

  const orb2 = ctx.createRadialGradient(
    x + w * 0.78 - panX,
    y + h * 0.72 - panY,
    w * 0.03,
    x + w * 0.78 - panX,
    y + h * 0.72 - panY,
    w * 0.55,
  );
  orb2.addColorStop(0, hexWithAlpha(accentSecondary, 0.34));
  orb2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(x, y, w, h);
}

/**
 * Procedural 60fps Atmospheric VFX Overlays (layered behind or in front of the poster card).
 */
function drawAtmosphericVfx(params: {
  ctx: CanvasRenderingContext2D;
  style: MotionVfxStyle;
  layer: 'back' | 'front';
  width: number;
  height: number;
  timeSec: number;
  accentPrimary: string;
  accentSecondary: string;
  audioLevel: number;
  parallaxX?: number;
  parallaxY?: number;
}) {
  const {
    ctx,
    style,
    layer,
    width,
    height,
    timeSec,
    accentPrimary,
    accentSecondary,
    audioLevel,
    parallaxX = 0,
    parallaxY = 0,
  } = params;

  if (style === 'none') return;
  const audioBoost = 1 + audioLevel * 0.65;

  ctx.save();
  if (style === 'golden_petals') {
    const count = layer === 'back' ? 18 : 16;
    const speedMul = layer === 'back' ? 0.55 : 1.15;
    for (let i = 0; i < count; i++) {
      const seed = i * 97.31 + (layer === 'back' ? 13 : 51);
      const xBase = ((Math.sin(seed) * 0.5 + 0.5) * width + parallaxX * speedMul) % width;
      const sway = Math.sin(timeSec * (1.2 + (i % 4) * 0.35) + seed) * 28 * speedMul;
      const px = (xBase + sway + width) % width;
      const isSpark = i % 3 === 0;
      const pyRaw = isSpark
        ? height - (((timeSec * (48 + (i % 5) * 14) * speedMul + seed * 19) % (height + 80)) - 40)
        : ((timeSec * (34 + (i % 4) * 12) * speedMul + seed * 23) % (height + 80)) - 40;
      const py = pyRaw + parallaxY * speedMul;

      ctx.save();
      ctx.translate(px, py);
      if (isSpark) {
        const r = (2.2 + (i % 3) * 1.1) * audioBoost;
        ctx.shadowColor = '#fbbf24';
        ctx.shadowBlur = 14 * audioBoost;
        ctx.fillStyle = i % 2 === 0 ? '#fde68a' : '#f59e0b';
        ctx.globalAlpha = Math.min(0.95, 0.45 + 0.35 * Math.sin(timeSec * 4 + seed) + audioLevel * 0.25);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.rotate(timeSec * (0.8 + (i % 3) * 0.4) + seed);
        const pw = (7 + (i % 4) * 2.5) * (0.9 + audioLevel * 0.3);
        const ph = pw * 0.52;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(251, 191, 36, 0.72)' : 'rgba(249, 115, 22, 0.62)';
        ctx.shadowColor = 'rgba(245, 158, 11, 0.65)';
        ctx.shadowBlur = 10 * audioBoost;
        ctx.beginPath();
        ctx.ellipse(0, 0, pw, ph, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  } else if (style === 'cosmic_nebula') {
    if (layer === 'back') {
      const clouds = [
        { cx: 0.28, cy: 0.3, r: 0.52, color: accentPrimary },
        { cx: 0.74, cy: 0.66, r: 0.48, color: '#818cf8' },
        { cx: 0.52, cy: 0.22, r: 0.4, color: accentSecondary },
      ];
      clouds.forEach((cl, idx) => {
        const dx = Math.sin(timeSec * 0.45 + idx * 2.1) * width * 0.08 + parallaxX * 0.5;
        const dy = Math.cos(timeSec * 0.38 + idx * 1.7) * height * 0.06 + parallaxY * 0.5;
        const grad = ctx.createRadialGradient(
          width * cl.cx + dx,
          height * cl.cy + dy,
          12,
          width * cl.cx + dx,
          height * cl.cy + dy,
          Math.max(width, height) * cl.r * (0.95 + audioLevel * 0.2),
        );
        grad.addColorStop(0, hexWithAlpha(cl.color, Math.min(0.45, 0.22 * audioBoost)));
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      });
    }
    const starCount = layer === 'back' ? 36 : 16;
    for (let i = 0; i < starCount; i++) {
      const s = i * 53.7 + (layer === 'front' ? 99 : 0);
      const sx = (((Math.sin(s) * 0.5 + 0.5) * width + timeSec * (layer === 'back' ? 5 : 14) + parallaxX) % width + width) % width;
      const sy = (((Math.cos(s * 1.3) * 0.5 + 0.5) * height + parallaxY) % height + height) % height;
      const twinkle = 0.28 + 0.72 * Math.abs(Math.sin(timeSec * (1.8 + (i % 5) * 0.45) + s));
      const r = (layer === 'back' ? 1.3 : 2.1) * (1 + (i % 3) * 0.35) * (0.9 + audioLevel * 0.4);
      ctx.fillStyle = i % 4 === 0 ? accentSecondary : '#f8fafc';
      ctx.globalAlpha = twinkle * (layer === 'back' ? 0.65 : 0.85);
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === 'warm_light_leak') {
    if (layer === 'front') {
      ctx.globalCompositeOperation = 'screen';
      const sweep1X = width * (0.15 + 0.7 * (0.5 + 0.5 * Math.sin(timeSec * 0.75)));
      const sweep1Y = height * (0.2 + 0.15 * Math.cos(timeSec * 0.5));
      const leak1 = ctx.createRadialGradient(
        sweep1X + parallaxX,
        sweep1Y + parallaxY,
        10,
        sweep1X + parallaxX,
        sweep1Y + parallaxY,
        Math.max(width, height) * 0.62,
      );
      leak1.addColorStop(0, `rgba(255, 196, 107, ${(0.28 * audioBoost).toFixed(3)})`);
      leak1.addColorStop(0.45, `rgba(249, 115, 22, ${(0.14 * audioBoost).toFixed(3)})`);
      leak1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = leak1;
      ctx.fillRect(0, 0, width, height);

      const sweep2X = width * (0.85 - 0.5 * (0.5 + 0.5 * Math.cos(timeSec * 0.6)));
      const leak2 = ctx.createRadialGradient(
        sweep2X - parallaxX * 0.5,
        height * 0.82,
        8,
        sweep2X - parallaxX * 0.5,
        height * 0.82,
        Math.max(width, height) * 0.5,
      );
      leak2.addColorStop(0, hexWithAlpha(accentPrimary, Math.min(0.32, 0.16 * audioBoost)));
      leak2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = leak2;
      ctx.fillRect(0, 0, width, height);
    }
  } else if (style === 'film_grain') {
    if (layer === 'front') {
      // Lightweight 60fps procedural cinema film grain specks + subtle vignette
      const specks = 170;
      const frameSeed = Math.floor(timeSec * 24) * 19.37;
      for (let i = 0; i < specks; i++) {
        const h1 = Math.sin(frameSeed + i * 12.9898) * 43758.5453;
        const h2 = Math.sin(frameSeed + i * 78.233) * 24634.6345;
        const gx = (h1 - Math.floor(h1)) * width;
        const gy = (h2 - Math.floor(h2)) * height;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.12)';
        ctx.fillRect(gx, gy, 2, 2);
      }
      const vig = ctx.createRadialGradient(
        width / 2,
        height / 2,
        Math.min(width, height) * 0.35,
        width / 2,
        height / 2,
        Math.max(width, height) * 0.78,
      );
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.42)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);
    }
  } else if (style === 'neon_rain') {
    const drops = layer === 'back' ? 28 : 22;
    const speed = layer === 'back' ? 280 : 480;
    ctx.lineCap = 'round';
    for (let i = 0; i < drops; i++) {
      const seed = i * 41.7 + (layer === 'front' ? 200 : 0);
      const x = (((Math.sin(seed) * 0.5 + 0.5) * (width + 120) - 60) + parallaxX * (layer === 'front' ? 1.2 : 0.4));
      const len = (24 + (i % 5) * 12) * (0.9 + audioLevel * 0.55);
      const y = ((timeSec * (speed + (i % 4) * 65) + seed * 37) % (height + len * 2)) - len;
      const strokeColor = i % 3 === 0 ? accentSecondary : accentPrimary;
      ctx.strokeStyle = hexWithAlpha(strokeColor, layer === 'front' ? 0.55 : 0.28);
      ctx.lineWidth = layer === 'front' ? 2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - len * 0.14, y + len);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Draws the optional bottom Live Audio Waveform equalizer bar (used in live preview AND 60fps video export).
 */
function drawLiveAudioWaveform(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  accentPrimary: string,
  accentSecondary: string,
  audioLevel: number,
  waveformBins: Uint8Array | null | undefined,
) {
  const barCount = 32;
  const barAreaW = Math.round(width * 0.78);
  const startX = Math.round((width - barAreaW) / 2);
  const baseY = Math.round(height - Math.max(26, height * 0.042));
  const maxBarH = Math.round(Math.min(72, height * 0.075));
  const step = barAreaW / barCount;
  const barW = Math.max(3, Math.floor(step * 0.56));

  ctx.save();
  // Sleek translucent pill backdrop for legibility on bright posters
  roundedRectPath(
    ctx,
    startX - 14,
    baseY - maxBarH / 2 - 12,
    barAreaW + 28,
    maxBarH + 24,
    18,
  );
  ctx.fillStyle = 'rgba(7, 9, 12, 0.52)';
  ctx.fill();
  ctx.strokeStyle = hexWithAlpha(accentPrimary, 0.35 + audioLevel * 0.4);
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.shadowColor = accentPrimary;
  ctx.shadowBlur = 10 + audioLevel * 18;

  for (let i = 0; i < barCount; i++) {
    const mirrorIdx = Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2);
    const envelope = 1 - mirrorIdx * 0.55;
    let mag = 0.14;
    if (waveformBins && waveformBins.length > 0) {
      const binIndex = Math.min(
        waveformBins.length - 1,
        Math.floor((i / barCount) * Math.min(waveformBins.length, 48)),
      );
      mag = Math.max(0.08, (waveformBins[binIndex] / 255) * 1.12);
    } else {
      // Gentle living idle shimmer when waveform is toggled ON without active mic/playback
      const wave =
        0.5 +
        0.5 * Math.sin(timeSec * 5.2 + i * 0.45) * Math.cos(timeSec * 2.7 - i * 0.22);
      mag = 0.12 + wave * (0.28 + audioLevel * 0.65);
    }

    const h = Math.max(5, Math.round(maxBarH * Math.min(1, mag * envelope)));
    const x = startX + i * step + (step - barW) / 2;
    const y = baseY - h / 2;

    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, accentSecondary);
    grad.addColorStop(1, accentPrimary);
    ctx.fillStyle = grad;
    roundedRectPath(ctx, x, y, barW, h, barW / 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCardTypography(
  ctx: CanvasRenderingContext2D,
  title: string,
  subtitle: string,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  accentPrimary: string,
  textScale = 1,
  alpha = 1,
  offsetX = 0,
  offsetY = 0,
  showScrim = true,
): { x: number; y: number; w: number; h: number } {
  if (!title.trim() && !subtitle.trim()) {
    return { x: boxX, y: boxY + boxH * 0.72, w: boxW, h: boxH * 0.25 };
  }
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

  if (showScrim) {
    const scrim = ctx.createLinearGradient(boxX, boxY + boxH * 0.48, boxX, boxY + boxH);
    scrim.addColorStop(0, 'rgba(9,9,11,0)');
    scrim.addColorStop(0.55, 'rgba(9,9,11,0.52)');
    scrim.addColorStop(1, 'rgba(9,9,11,0.88)');
    ctx.fillStyle = scrim;
    ctx.fillRect(boxX, boxY + boxH * 0.48, boxW, boxH * 0.52);
  }

  const padX = Math.round(boxW * 0.08);
  const maxTextW = Math.max(80, boxW - padX * 2);
  const clampedScale = Math.max(0.7, Math.min(1.6, textScale));
  const titleSize = Math.max(20, Math.round(Math.min(boxW, boxH) * 0.072 * clampedScale));
  const subSize = Math.max(13, Math.round(titleSize * 0.46));

  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';

  const anchorX = boxX + padX + offsetX;
  const bottomY = boxY + boxH - Math.round(boxH * 0.07) + offsetY;
  let cursorY = bottomY;

  if (subtitle.trim()) {
    ctx.font = `500 ${subSize}px "Noto Sans Devanagari", "Poppins", "Plus Jakarta Sans", sans-serif`;
    const subLines = wrapCanvasLines(ctx, subtitle, maxTextW, 2);
    ctx.fillStyle = 'rgba(228, 228, 231, 0.92)';
    for (let i = subLines.length - 1; i >= 0; i--) {
      ctx.fillText(subLines[i], anchorX, cursorY);
      cursorY -= Math.round(subSize * 1.32);
    }
    cursorY -= 8;
  }

  if (title.trim()) {
    ctx.font = `800 ${titleSize}px "Noto Sans Devanagari", "Poppins", "Plus Jakarta Sans", sans-serif`;
    const titleLines = wrapCanvasLines(ctx, title, maxTextW, 2);
    ctx.shadowColor = 'rgba(0,0,0,0.72)';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#fafafa';
    for (let i = titleLines.length - 1; i >= 0; i--) {
      ctx.fillText(titleLines[i], anchorX, cursorY);
      cursorY -= Math.round(titleSize * 1.15);
    }
    ctx.shadowBlur = 0;

    ctx.fillStyle = accentPrimary;
    roundedRectPath(ctx, anchorX, cursorY - 12, Math.round(boxW * 0.14), 5, 3);
    ctx.fill();
    cursorY -= 16;
  }

  ctx.restore();
  return {
    x: anchorX - 10,
    y: Math.max(0, cursorY - 10),
    w: maxTextW + 20,
    h: Math.max(64, bottomY - cursorY + 24),
  };
}

/**
 * Renders any of the 5 Pro 60fps Motion Presets OR Classic Ken Burns presets onto an untainted Canvas
 * with zero-cropping Contain mode, dynamic natural aspect ratio, Auto/Eyedropper glow,
 * 60fps VFX overlays, 2.5D parallax depth, direct touch offsets, and Audio-Reactive Glow + Waveform.
 */
export function drawProMotionFrame(params: MotionRenderOptions) {
  const {
    ctx,
    preset,
    scene,
    asset,
    width,
    height,
    timeSec,
    durationSec,
    accentPrimary,
    accentSecondary,
    fitMode,
    cardScalePct,
    vfxStyle,
    cardOffsetX = 0,
    cardOffsetY = 0,
    textOffsetX = 0,
    textOffsetY = 0,
    textScale = 1,
    audioLevel = 0,
    waveformBins = null,
    showWaveform = false,
    hitBoxesOut,
  } = params;

  const dur = Math.max(1, durationSec);
  const progress = (timeSec % dur) / dur;
  const tau = progress * Math.PI * 2;
  const glowBoost = 1 + audioLevel * 0.72;

  ctx.save();

  // Stage dark studio background + audio-reactive ambient accent glow (slower background parallax)
  ctx.fillStyle = '#07090c';
  ctx.fillRect(0, 0, width, height);

  const bgDriftX = Math.sin(tau * 0.5) * width * 0.04;
  const bgDriftY = Math.cos(tau * 0.5) * height * 0.03;

  const stageGlow = ctx.createRadialGradient(
    width * 0.5 + bgDriftX,
    height * 0.45 + bgDriftY,
    width * 0.05,
    width * 0.5 + bgDriftX,
    height * 0.5 + bgDriftY,
    Math.max(width, height) * (0.72 + audioLevel * 0.12),
  );
  stageGlow.addColorStop(0, hexWithAlpha(accentPrimary, Math.min(0.55, 0.24 * glowBoost)));
  stageGlow.addColorStop(0.55, '#0b1015');
  stageGlow.addColorStop(1, '#050608');
  ctx.fillStyle = stageGlow;
  ctx.fillRect(0, 0, width, height);

  // Subtle ambient studio grid lines drifting slowly
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 1;
  const gridStep = Math.round(Math.min(width, height) / 14);
  const gridOffX = ((bgDriftX * 0.35) % gridStep + gridStep) % gridStep;
  const gridOffY = ((bgDriftY * 0.35) % gridStep + gridStep) % gridStep;
  for (let gx = gridOffX - gridStep; gx < width + gridStep; gx += gridStep) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }
  for (let gy = gridOffY - gridStep; gy < height + gridStep; gy += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }

  // Back-layer 60fps VFX (drifts slower than foreground card for 3D depth)
  drawAtmosphericVfx({
    ctx,
    style: vfxStyle,
    layer: 'back',
    width,
    height,
    timeSec,
    accentPrimary,
    accentSecondary,
    audioLevel,
    parallaxX: bgDriftX * 0.7,
    parallaxY: bgDriftY * 0.7,
  });

  const { cardW, cardH } = computeCardBox(width, height, asset, fitMode, cardScalePct);
  const cardX = -cardW / 2;
  const cardY = -cardH / 2;
  const radius = Math.round(Math.min(cardW, cardH) * 0.055);
  const centerX = width / 2 + cardOffsetX;
  const centerY = (showWaveform ? height * 0.46 : height * 0.5) + cardOffsetY;

  let textHitBox = {
    x: centerX - cardW / 2,
    y: centerY + cardH * 0.2,
    w: cardW,
    h: cardH * 0.3,
  };
  let cardHitBox = {
    x: centerX - cardW / 2,
    y: centerY - cardH / 2,
    w: cardW,
    h: cardH,
  };

  if (!isAdvancedPreset(preset)) {
    // Classic Ken Burns Presets — upgraded to respect Contain (No-Crop), Card Scale, Touch Offsets & Audio Glow
    const t = Math.max(0, Math.min(1, progress));
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    let kbZoom = 1.0;
    let kbPanX = 0;
    let kbPanY = 0;
    let kbAlpha = 1;

    switch (preset) {
      case 'zoom_in':
      case 'zoom':
        kbZoom = fitMode === 'contain' ? 1.0 + ease * 0.08 : 1.0 + ease * 0.16;
        break;
      case 'zoom_out':
        kbZoom = fitMode === 'contain' ? 1.08 - ease * 0.08 : 1.16 - ease * 0.16;
        break;
      case 'pan_left':
        kbZoom = fitMode === 'contain' ? 1.04 : 1.12;
        kbPanX = (0.5 - ease) * cardW * 0.06;
        break;
      case 'pan_right':
        kbZoom = fitMode === 'contain' ? 1.04 : 1.12;
        kbPanX = (ease - 0.5) * cardW * 0.06;
        break;
      case 'slide_up':
        kbZoom = fitMode === 'contain' ? 1.04 : 1.12;
        kbPanY = (0.5 - ease) * cardH * 0.06;
        break;
      case 'pulse':
        kbZoom = 1.0 + Math.sin(tau) * 0.05 + audioLevel * 0.03;
        break;
      case 'fade':
        kbAlpha = 0.72 + ease * 0.28;
        kbZoom = 1.0 + ease * 0.05;
        break;
    }

    ctx.save();
    ctx.globalAlpha = kbAlpha;
    ctx.translate(centerX, centerY);

    ctx.shadowColor = hexWithAlpha(accentPrimary, Math.min(0.85, 0.35 * glowBoost));
    ctx.shadowBlur = 32 * glowBoost;
    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.fillStyle = '#09090b';
    ctx.fill();
    ctx.shadowBlur = 0;

    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.save();
    ctx.clip();
    drawFittedImage(
      ctx,
      asset,
      cardX,
      cardY,
      cardW,
      cardH,
      accentPrimary,
      accentSecondary,
      fitMode,
      kbZoom,
      kbPanX,
      kbPanY,
    );
    ctx.restore();

    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.lineWidth = 2;
    ctx.strokeStyle = hexWithAlpha(accentSecondary, 0.5 + audioLevel * 0.35);
    ctx.stroke();
    ctx.restore();

    textHitBox = drawCardTypography(
      ctx,
      scene.title,
      scene.subtitle,
      centerX - cardW / 2,
      centerY - cardH / 2,
      cardW,
      cardH,
      accentPrimary,
      textScale,
      1,
      textOffsetX,
      textOffsetY,
    );
  } else if (preset === 'card_tilt_3d') {
    const tiltX = Math.sin(tau) * 0.13;
    const tiltY = Math.cos(tau) * 0.095;
    const scaleX = 1 - Math.abs(Math.sin(tau)) * 0.055;
    const scaleY = 1 - Math.abs(Math.cos(tau)) * 0.035;

    // Grounded dynamic ambient shadow (separate subtle parallax offset)
    ctx.save();
    ctx.translate(centerX - Math.sin(tau) * 26, centerY + 26 - Math.cos(tau) * 14);
    ctx.transform(scaleX, tiltY * 0.34, tiltX * 0.42, scaleY, 0, 0);
    ctx.shadowColor = hexWithAlpha(accentPrimary, Math.min(0.85, 0.45 * glowBoost));
    ctx.shadowBlur = 48 * glowBoost;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    roundedRectPath(ctx, cardX + 8, cardY + 8, cardW - 16, cardH - 16, radius);
    ctx.fill();
    ctx.restore();

    // Tilted 3D card body (1.0x foreground motion speed)
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.transform(scaleX, tiltY * 0.4, tiltX * 0.48, scaleY, 0, 0);

    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.save();
    ctx.clip();
    drawFittedImage(
      ctx,
      asset,
      cardX,
      cardY,
      cardW,
      cardH,
      accentPrimary,
      accentSecondary,
      fitMode,
      fitMode === 'contain' ? 1.0 : 1.08,
      fitMode === 'contain' ? 0 : -Math.sin(tau) * 16,
      fitMode === 'contain' ? 0 : -Math.cos(tau) * 12,
    );

    // Sweeping specular glass sheen
    const sheenPos = -cardW * 0.8 + ((progress * 1.6) % 1.6) * cardW * 1.5;
    const sheenGrad = ctx.createLinearGradient(
      cardX + sheenPos,
      cardY,
      cardX + sheenPos + cardW * 0.38,
      cardY + cardH * 0.6,
    );
    sheenGrad.addColorStop(0, 'rgba(255,255,255,0)');
    sheenGrad.addColorStop(0.5, `rgba(255,255,255,${(0.18 + audioLevel * 0.12).toFixed(2)})`);
    sheenGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheenGrad;
    ctx.fillRect(cardX, cardY, cardW, cardH);
    ctx.restore();

    // Crisp neon rim highlight
    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.shadowColor = accentPrimary;
    ctx.shadowBlur = 16 * glowBoost;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = hexWithAlpha(accentSecondary, Math.min(1, 0.72 + audioLevel * 0.28));
    ctx.stroke();
    ctx.restore();

    // Foreground typography layer (faster 1.3x parallax depth + touch draggable)
    textHitBox = drawCardTypography(
      ctx,
      scene.title,
      scene.subtitle,
      centerX - cardW / 2,
      centerY - cardH / 2,
      cardW,
      cardH,
      accentPrimary,
      textScale,
      1,
      textOffsetX - Math.sin(tau) * 8,
      textOffsetY - Math.cos(tau) * 5,
    );
  } else if (preset === 'neon_pulse') {
    const pulse = 0.5 + 0.5 * Math.sin(tau * 2);
    const breathScale = 0.985 + pulse * 0.025 + audioLevel * 0.025;

    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.scale(breathScale, breathScale);

    // Multi-layer outer audio-reactive neon aura
    ctx.save();
    ctx.shadowColor = accentPrimary;
    ctx.shadowBlur = (26 + pulse * 42) * glowBoost;
    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.lineWidth = (5 + pulse * 4) * (0.95 + audioLevel * 0.35);
    ctx.strokeStyle = accentPrimary;
    ctx.stroke();
    ctx.restore();

    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.save();
    ctx.clip();
    drawFittedImage(
      ctx,
      asset,
      cardX,
      cardY,
      cardW,
      cardH,
      accentPrimary,
      accentSecondary,
      fitMode,
      fitMode === 'contain' ? 1.0 : 1.04 + pulse * 0.04,
    );
    ctx.restore();

    // Rotating gradient neon border stroke
    const gx1 = Math.cos(tau) * cardW * 0.7;
    const gy1 = Math.sin(tau) * cardH * 0.7;
    const borderGrad = ctx.createLinearGradient(gx1, gy1, -gx1, -gy1);
    borderGrad.addColorStop(0, accentPrimary);
    borderGrad.addColorStop(0.5, accentSecondary);
    borderGrad.addColorStop(1, '#ffffff');
    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.lineWidth = 4;
    ctx.strokeStyle = borderGrad;
    ctx.stroke();
    ctx.restore();

    textHitBox = drawCardTypography(
      ctx,
      scene.title,
      scene.subtitle,
      centerX - cardW / 2,
      centerY - cardH / 2,
      cardW,
      cardH,
      accentSecondary,
      textScale,
      1,
      textOffsetX,
      textOffsetY,
    );
  } else if (preset === 'floating_levitation') {
    const hoverSin = Math.sin(tau);
    const liftY = hoverSin * Math.round(height * 0.036);
    const swayRot = Math.cos(tau) * 0.02;
    const shadowScale = 0.84 + (hoverSin + 1) * 0.12 + audioLevel * 0.1;
    const shadowAlpha = 0.34 + (hoverSin + 1) * 0.16;

    // Dynamic elliptical floor shadow tinted with accent glow
    ctx.save();
    ctx.translate(centerX, Math.min(height - 32, centerY + cardH * 0.56));
    ctx.scale(shadowScale, 0.2);
    const floorGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, cardW * 0.56);
    floorGrad.addColorStop(0, `rgba(0, 0, 0, ${shadowAlpha.toFixed(3)})`);
    floorGrad.addColorStop(0.6, hexWithAlpha(accentPrimary, Math.min(0.6, 0.25 * glowBoost)));
    floorGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = floorGrad;
    ctx.beginPath();
    ctx.arc(0, 0, cardW * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Levitating card
    const levY = centerY - Math.round(height * 0.02) + liftY;
    cardHitBox = { x: centerX - cardW / 2, y: levY - cardH / 2, w: cardW, h: cardH };

    ctx.save();
    ctx.translate(centerX, levY);
    ctx.rotate(swayRot);

    ctx.shadowColor = hexWithAlpha(accentPrimary, Math.min(0.75, 0.32 * glowBoost));
    ctx.shadowBlur = 28 * glowBoost;
    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.fillStyle = '#09090b';
    ctx.fill();
    ctx.shadowBlur = 0;

    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.save();
    ctx.clip();
    drawFittedImage(
      ctx,
      asset,
      cardX,
      cardY,
      cardW,
      cardH,
      accentPrimary,
      accentSecondary,
      fitMode,
      fitMode === 'contain' ? 1.0 : 1.06,
      0,
      fitMode === 'contain' ? 0 : -liftY * 0.25,
    );
    ctx.restore();

    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.lineWidth = 2;
    ctx.strokeStyle = hexWithAlpha(accentSecondary, 0.45 + audioLevel * 0.35);
    ctx.stroke();
    ctx.restore();

    textHitBox = drawCardTypography(
      ctx,
      scene.title,
      scene.subtitle,
      centerX - cardW / 2,
      levY - cardH / 2,
      cardW,
      cardH,
      accentPrimary,
      textScale,
      1,
      textOffsetX,
      textOffsetY,
    );
  } else if (preset === 'glitch_reveal') {
    const burstCycle = (progress * 3) % 1;
    const isGlitching =
      burstCycle < 0.22 || (burstCycle > 0.62 && burstCycle < 0.72) || audioLevel > 0.62;
    const jitterSeed = Math.sin(timeSec * 89.3) * Math.cos(timeSec * 47.1);
    const rgbShift = isGlitching ? Math.round((10 + Math.abs(jitterSeed) * 16) * glowBoost) : 2;

    const fullX = Math.round(centerX - cardW / 2);
    const fullY = Math.round(centerY - cardH / 2);
    const fullW = cardW;
    const fullH = cardH;
    cardHitBox = { x: fullX, y: fullY, w: fullW, h: fullH };

    ctx.save();
    roundedRectPath(ctx, fullX, fullY, fullW, fullH, Math.round(radius * 0.75));
    ctx.clip();

    drawFittedImage(
      ctx,
      asset,
      fullX,
      fullY,
      fullW,
      fullH,
      accentPrimary,
      accentSecondary,
      fitMode,
      fitMode === 'contain' ? 1.0 : 1.05 + progress * 0.04,
    );

    if (isGlitching) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.42;
      drawFittedImage(
        ctx,
        asset,
        fullX - rgbShift,
        fullY,
        fullW,
        fullH,
        '#06b6d4',
        '#38bdf8',
        fitMode,
        fitMode === 'contain' ? 1.0 : 1.05 + progress * 0.04,
      );
      ctx.fillStyle = 'rgba(6, 182, 212, 0.2)';
      ctx.fillRect(fullX - rgbShift, fullY, fullW, fullH);

      drawFittedImage(
        ctx,
        asset,
        fullX + rgbShift,
        fullY + Math.round(jitterSeed * 4),
        fullW,
        fullH,
        '#f43f5e',
        '#fb7185',
        fitMode,
        fitMode === 'contain' ? 1.0 : 1.05 + progress * 0.04,
      );
      ctx.fillStyle = 'rgba(244, 63, 94, 0.2)';
      ctx.fillRect(fullX + rgbShift, fullY, fullW, fullH);
      ctx.restore();

      for (let s = 0; s < 5; s++) {
        const sliceH = Math.round(fullH * (0.025 + ((s * 17) % 5) * 0.012));
        const sliceY =
          fullY + Math.round(((Math.sin(timeSec * 31 + s * 2.3) + 1) / 2) * (fullH - sliceH));
        const shiftX = Math.round(Math.cos(timeSec * 53 + s * 4.1) * 30);
        ctx.save();
        ctx.beginPath();
        ctx.rect(fullX, sliceY, fullW, sliceH);
        ctx.clip();
        drawFittedImage(
          ctx,
          asset,
          fullX + shiftX,
          fullY,
          fullW,
          fullH,
          accentPrimary,
          accentSecondary,
          fitMode,
          fitMode === 'contain' ? 1.0 : 1.05 + progress * 0.04,
        );
        ctx.fillStyle = s % 2 === 0 ? hexWithAlpha(accentPrimary, 0.22) : 'rgba(244,63,94,0.22)';
        ctx.fillRect(fullX, sliceY, fullW, sliceH);
        ctx.restore();
      }
    }

    // Subtle CRT scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    for (let sy = fullY; sy < fullY + fullH; sy += 6) {
      ctx.fillRect(fullX, sy, fullW, 2);
    }
    ctx.restore();

    roundedRectPath(ctx, fullX, fullY, fullW, fullH, Math.round(radius * 0.75));
    ctx.shadowColor = isGlitching ? '#f43f5e' : accentPrimary;
    ctx.shadowBlur = 16 * glowBoost;
    ctx.lineWidth = 2;
    ctx.strokeStyle = isGlitching ? '#f43f5e' : hexWithAlpha(accentPrimary, 0.7);
    ctx.stroke();
    ctx.shadowBlur = 0;

    textHitBox = drawCardTypography(
      ctx,
      scene.title,
      scene.subtitle,
      fullX,
      fullY,
      fullW,
      fullH,
      accentPrimary,
      textScale,
      1,
      textOffsetX + (isGlitching ? Math.round(jitterSeed * 7) : 0),
      textOffsetY,
    );
  } else if (preset === 'parallax_zoom') {
    const ease = 0.5 - 0.5 * Math.cos(tau);
    // Layer 1 (Background blurred/dimmed atmospheric plane — slower opposite drift 0.45x)
    ctx.save();
    drawFittedImage(
      ctx,
      asset,
      0,
      0,
      width,
      height,
      accentPrimary,
      accentSecondary,
      'cover',
      1.08 + ease * 0.06,
      Math.sin(tau) * 14,
      Math.cos(tau) * 10,
    );
    ctx.fillStyle = 'rgba(7, 9, 12, 0.72)';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // Re-tint ambient aura over dimmed backdrop
    const aura = ctx.createRadialGradient(
      centerX,
      centerY,
      cardW * 0.1,
      centerX,
      centerY,
      Math.max(width, height) * 0.65,
    );
    aura.addColorStop(0, hexWithAlpha(accentPrimary, Math.min(0.45, 0.24 * glowBoost)));
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, width, height);

    // Layer 2 (Foreground Hero Poster Card — distinct 1.0x zoom & parallax drift)
    const midScale = 0.96 + ease * 0.06 + audioLevel * 0.025;
    const midShiftX = -Math.sin(tau) * 20;
    const midShiftY = -Math.cos(tau) * 14;
    const heroX = centerX + midShiftX;
    const heroY = centerY + midShiftY;
    cardHitBox = {
      x: heroX - (cardW * midScale) / 2,
      y: heroY - (cardH * midScale) / 2,
      w: cardW * midScale,
      h: cardH * midScale,
    };

    ctx.save();
    ctx.translate(heroX, heroY);
    ctx.scale(midScale, midScale);

    ctx.shadowColor = hexWithAlpha(accentPrimary, Math.min(0.85, 0.45 * glowBoost));
    ctx.shadowBlur = 44 * glowBoost;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = '#09090b';
    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.save();
    ctx.clip();
    drawFittedImage(
      ctx,
      asset,
      cardX,
      cardY,
      cardW,
      cardH,
      accentPrimary,
      accentSecondary,
      fitMode,
      fitMode === 'contain' ? 1.0 : 1.08 + ease * 0.08,
      fitMode === 'contain' ? 0 : -midShiftX * 0.45,
      fitMode === 'contain' ? 0 : -midShiftY * 0.45,
    );
    ctx.restore();

    roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = hexWithAlpha(accentPrimary, 0.72 + audioLevel * 0.28);
    ctx.stroke();
    ctx.restore();

    // Layer 3 (Foreground floating typography — fastest 1.4x parallax depth)
    const fgShiftX = -Math.sin(tau) * 32;
    const fgShiftY = -Math.cos(tau) * 18;
    textHitBox = drawCardTypography(
      ctx,
      scene.title,
      scene.subtitle,
      centerX - cardW / 2,
      centerY - cardH / 2,
      cardW,
      cardH,
      accentPrimary,
      textScale,
      1,
      textOffsetX + fgShiftX,
      textOffsetY + fgShiftY,
      true,
    );
  }

  // Front-layer 60fps VFX overlay (moves faster than background layer for subtle depth)
  drawAtmosphericVfx({
    ctx,
    style: vfxStyle,
    layer: 'front',
    width,
    height,
    timeSec,
    accentPrimary,
    accentSecondary,
    audioLevel,
    parallaxX: -bgDriftX * 1.15,
    parallaxY: -bgDriftY * 1.15,
  });

  // Optional Bottom Live Audio Waveform bar
  if (showWaveform) {
    drawLiveAudioWaveform(
      ctx,
      width,
      height,
      timeSec,
      accentPrimary,
      accentSecondary,
      audioLevel,
      waveformBins,
    );
  }

  if (hitBoxesOut) {
    hitBoxesOut.card = cardHitBox;
    hitBoxesOut.text = textHitBox;
  }

  ctx.restore();
}

/**
 * Generates clean, zero-dependency, standalone embeddable HTML + CSS @keyframes code
 * honoring Full Image (No Crop) contain mode, Auto/Eyedropper glow color, Card Scale,
 * VFX overlay, and optional Live Audio Waveform bar.
 */
export function buildCleanEmbedHtmlCss(params: {
  preset: StudioMotionPresetId;
  title: string;
  subtitle: string;
  aspect: VideoAspectRatio;
  durationSec: number;
  accentPrimary: string;
  accentSecondary: string;
  fitMode: ImageFitMode;
  cardScalePct: number;
  vfxStyle: MotionVfxStyle;
  showWaveform: boolean;
  imageUrl?: string;
  naturalWidth?: number;
  naturalHeight?: number;
}): string {
  const {
    preset,
    title,
    subtitle,
    aspect,
    durationSec,
    accentPrimary,
    accentSecondary,
    fitMode,
    cardScalePct,
    vfxStyle,
    showWaveform,
    imageUrl,
    naturalWidth,
    naturalHeight,
  } = params;

  const safeTitle = escapeHtml(title.trim() || 'OmniFlow Motion Studio');
  const safeSub = escapeHtml(subtitle.trim() || 'Pure 60fps CSS Motion Card');
  const aspectCss =
    fitMode === 'contain' && naturalWidth && naturalHeight
      ? `${naturalWidth} / ${naturalHeight}`
      : aspect === '9:16'
        ? '9 / 16'
        : aspect === '16:9'
          ? '16 / 9'
          : '1 / 1';
  const baseMaxPx = aspect === '16:9' ? 720 : aspect === '1:1' ? 460 : 380;
  const maxWidthPx = `${Math.round((baseMaxPx * Math.max(70, Math.min(110, cardScalePct))) / 100)}px`;
  const hasPublicImage = Boolean(imageUrl && /^https?:\/\//i.test(imageUrl));
  const bgSizeCss = fitMode === 'contain' ? 'contain' : 'cover';
  const bgLayerCss = hasPublicImage
    ? `background-image: url('${escapeHtml(imageUrl!)}'); background-size: ${bgSizeCss}; background-repeat: no-repeat; background-position: center; background-color: #07090c;`
    : `background: radial-gradient(circle at 24% 22%, ${accentPrimary}55, transparent 58%), radial-gradient(circle at 78% 76%, ${accentSecondary}44, transparent 55%), linear-gradient(135deg, #09151a 0%, #0f242c 50%, #09090b 100%);`;

  let presetCss = '';
  let extraMarkup = '';

  if (preset === 'card_tilt_3d') {
    presetCss = `
  .omf-stage { perspective: 1100px; }
  .omf-card {
    transform-style: preserve-3d;
    animation: omfTilt3d ${durationSec}s ease-in-out infinite;
    box-shadow: 0 28px 60px rgba(0, 0, 0, 0.72), 0 0 36px ${accentPrimary}55, 0 0 0 1px ${accentSecondary}66;
  }
  .omf-card::after {
    content: "";
    position: absolute;
    inset: -40%;
    background: linear-gradient(115deg, transparent 35%, rgba(255,255,255,0.22) 50%, transparent 65%);
    transform: translateX(-100%);
    animation: omfSheen ${durationSec}s ease-in-out infinite;
    pointer-events: none;
  }
  @keyframes omfTilt3d {
    0%, 100% { transform: rotateX(7deg) rotateY(-10deg) scale(1); }
    25% { transform: rotateX(-5deg) rotateY(9deg) scale(1.02); }
    50% { transform: rotateX(-7deg) rotateY(10deg) scale(1); }
    75% { transform: rotateX(6deg) rotateY(-8deg) scale(1.02); }
  }
  @keyframes omfSheen {
    0% { transform: translateX(-95%) rotate(12deg); }
    100% { transform: translateX(95%) rotate(12deg); }
  }`;
  } else if (preset === 'neon_pulse') {
    presetCss = `
  .omf-card {
    border: 2px solid ${accentPrimary};
    animation: omfNeonPulse ${Math.max(2, durationSec / 2)}s ease-in-out infinite alternate;
  }
  @keyframes omfNeonPulse {
    0% {
      transform: scale(0.985);
      box-shadow: 0 0 18px ${accentPrimary}88, 0 0 42px ${accentSecondary}44, inset 0 0 18px ${accentPrimary}33;
      border-color: ${accentPrimary};
    }
    100% {
      transform: scale(1.015);
      box-shadow: 0 0 34px ${accentPrimary}, 0 0 76px ${accentSecondary}99, inset 0 0 26px ${accentSecondary}44;
      border-color: ${accentSecondary};
    }
  }`;
  } else if (preset === 'floating_levitation') {
    presetCss = `
  .omf-card {
    animation: omfFloat ${durationSec}s ease-in-out infinite;
    box-shadow: 0 24px 54px rgba(0, 0, 0, 0.65), 0 0 32px ${accentPrimary}44;
  }
  .omf-shadow {
    width: 68%;
    height: 22px;
    margin: 18px auto 0;
    border-radius: 50%;
    background: radial-gradient(ellipse at center, rgba(0,0,0,0.68) 0%, ${accentPrimary}44 55%, transparent 75%);
    animation: omfFloatShadow ${durationSec}s ease-in-out infinite;
  }
  @keyframes omfFloat {
    0%, 100% { transform: translateY(8px) rotate(-0.8deg); }
    50% { transform: translateY(-18px) rotate(0.8deg); }
  }
  @keyframes omfFloatShadow {
    0%, 100% { transform: scale(1.06); opacity: 0.72; }
    50% { transform: scale(0.82); opacity: 0.36; }
  }`;
    extraMarkup += `\n    <div class="omf-shadow" aria-hidden="true"></div>`;
  } else if (preset === 'glitch_reveal') {
    presetCss = `
  .omf-card {
    border: 1px solid ${accentPrimary}88;
    animation: omfGlitchFrame ${durationSec}s steps(2, end) infinite;
  }
  .omf-card::before {
    content: "";
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(0deg, rgba(0,0,0,0.16) 0 2px, transparent 2px 6px);
    pointer-events: none;
    z-index: 3;
  }
  .omf-title {
    animation: omfGlitchText ${Math.max(2, durationSec / 2)}s infinite;
  }
  @keyframes omfGlitchFrame {
    0%, 82%, 100% { transform: translate(0, 0); filter: hue-rotate(0deg); }
    85% { transform: translate(-5px, 2px); filter: hue-rotate(18deg) contrast(1.15); }
    88% { transform: translate(6px, -2px); filter: hue-rotate(-18deg) saturate(1.3); }
    92% { transform: translate(-3px, 1px); }
  }
  @keyframes omfGlitchText {
    0%, 78%, 100% { text-shadow: 0 2px 12px rgba(0,0,0,0.65); }
    80% { text-shadow: -4px 0 #06b6d4, 4px 0 #f43f5e; }
    84% { text-shadow: 4px 0 #06b6d4, -4px 0 #f43f5e; }
    88% { text-shadow: -2px 0 ${accentPrimary}, 2px 0 #f43f5e; }
  }`;
  } else if (preset === 'parallax_zoom') {
    presetCss = `
  .omf-bg {
    animation: omfParallaxBg ${durationSec}s ease-in-out infinite alternate;
  }
  .omf-content {
    animation: omfParallaxFg ${durationSec}s ease-in-out infinite alternate;
  }
  @keyframes omfParallaxBg {
    0% { transform: scale(1.02) translate3d(-8px, -6px, 0); }
    100% { transform: scale(${fitMode === 'contain' ? '1.06' : '1.16'}) translate3d(8px, 6px, 0); }
  }
  @keyframes omfParallaxFg {
    0% { transform: translate3d(10px, 6px, 0); }
    100% { transform: translate3d(-10px, -6px, 0); }
  }`;
  } else {
    const kfMap: Record<VideoTransition, string> = {
      zoom_in: `0% { transform: scale(1); } 100% { transform: scale(${fitMode === 'contain' ? '1.08' : '1.18'}); }`,
      zoom_out: `0% { transform: scale(${fitMode === 'contain' ? '1.08' : '1.18'}); } 100% { transform: scale(1); }`,
      pan_left: `0% { transform: scale(1.06) translateX(3%); } 100% { transform: scale(1.06) translateX(-3%); }`,
      pan_right: `0% { transform: scale(1.06) translateX(-3%); } 100% { transform: scale(1.06) translateX(3%); }`,
      pulse: `0%, 100% { transform: scale(1); } 50% { transform: scale(1.06); }`,
      fade: `0% { opacity: 0.72; transform: scale(1); } 100% { opacity: 1; transform: scale(1.05); }`,
      slide_up: `0% { transform: scale(1.05) translateY(2%); } 100% { transform: scale(1.05) translateY(-2%); }`,
      zoom: `0% { transform: scale(1); } 100% { transform: scale(1.1); }`,
    };
    presetCss = `
  .omf-bg {
    animation: omfKenBurns ${durationSec}s ease-in-out infinite alternate;
  }
  @keyframes omfKenBurns {
    ${kfMap[preset]}
  }`;
  }

  let vfxCss = '';
  let vfxMarkup = '';
  if (vfxStyle !== 'none') {
    vfxMarkup = `\n      <div class="omf-vfx omf-vfx-${vfxStyle}" aria-hidden="true"></div>`;
    vfxCss = `
  .omf-vfx {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 2;
  }
  .omf-vfx-warm_light_leak {
    background: radial-gradient(circle at 20% 20%, rgba(255,196,107,0.3), transparent 55%), radial-gradient(circle at 80% 80%, ${accentPrimary}33, transparent 50%);
    mix-blend-mode: screen;
    animation: omfVfxPulse ${durationSec}s ease-in-out infinite alternate;
  }
  .omf-vfx-cosmic_nebula {
    background: radial-gradient(circle at 30% 25%, ${accentPrimary}44, transparent 52%), radial-gradient(circle at 75% 70%, rgba(129,140,248,0.34), transparent 55%);
    animation: omfVfxPulse ${durationSec}s ease-in-out infinite alternate;
  }
  .omf-vfx-golden_petals {
    background-image: radial-gradient(circle, rgba(251,191,36,0.75) 2px, transparent 3px), radial-gradient(circle, rgba(249,115,22,0.55) 1.5px, transparent 2.5px);
    background-size: 64px 64px, 92px 92px;
    animation: omfVfxDrift ${durationSec}s linear infinite;
  }
  .omf-vfx-neon_rain {
    background-image: repeating-linear-gradient(102deg, transparent 0 28px, ${accentPrimary}44 28px 30px, transparent 30px 64px);
    animation: omfVfxDrift ${Math.max(1.5, durationSec * 0.5)}s linear infinite;
  }
  .omf-vfx-film_grain {
    background: radial-gradient(circle at center, transparent 48%, rgba(0,0,0,0.46) 100%);
  }
  @keyframes omfVfxPulse { 0% { opacity: 0.55; } 100% { opacity: 1; } }
  @keyframes omfVfxDrift { 0% { background-position: 0 0; } 100% { background-position: 0 180px; } }`;
  }

  let waveMarkup = '';
  let waveCss = '';
  if (showWaveform) {
    const bars = Array.from({ length: 18 }, (_, i) => {
      const delay = ((i * 0.08) % 0.9).toFixed(2);
      return `<span style="--d:${delay}s"></span>`;
    }).join('');
    waveMarkup = `\n    <div class="omf-wave" aria-hidden="true">${bars}</div>`;
    waveCss = `
  .omf-wave {
    margin: 14px auto 0;
    padding: 8px 14px;
    border-radius: 999px;
    background: rgba(7,9,12,0.72);
    border: 1px solid ${accentPrimary}55;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    height: 36px;
    width: fit-content;
  }
  .omf-wave span {
    width: 3px;
    height: 10px;
    border-radius: 999px;
    background: linear-gradient(180deg, ${accentSecondary}, ${accentPrimary});
    box-shadow: 0 0 8px ${accentPrimary};
    animation: omfWaveBar 0.9s ease-in-out var(--d) infinite alternate;
  }
  @keyframes omfWaveBar {
    0% { height: 6px; opacity: 0.55; }
    100% { height: 22px; opacity: 1; }
  }`;
  }

  return `<!-- OmniFlow 60fps Motion Card (${preset} · ${fitMode}) — Drop directly into any HTML page -->
<div class="omf-stage">
  <div class="omf-wrap">
    <div class="omf-card">
      <div class="omf-bg"></div>${vfxMarkup}
      <div class="omf-scrim"></div>
      <div class="omf-content">
        <span class="omf-accent"></span>
        <h2 class="omf-title">${safeTitle}</h2>
        <p class="omf-sub">${safeSub}</p>
      </div>
    </div>${extraMarkup}${waveMarkup}
  </div>
</div>

<style>
  .omf-stage {
    display: grid;
    place-items: center;
    padding: 28px 16px;
    background: radial-gradient(circle at 50% 42%, ${accentPrimary}28 0%, #07090c 68%);
    font-family: 'Noto Sans Devanagari', 'Poppins', system-ui, -apple-system, sans-serif;
  }
  .omf-wrap {
    width: 100%;
    max-width: ${maxWidthPx};
  }
  .omf-card {
    position: relative;
    width: 100%;
    aspect-ratio: ${aspectCss};
    border-radius: 22px;
    overflow: hidden;
    background: #07090c;
    border: 1px solid ${accentSecondary}55;
    box-shadow: 0 0 32px ${accentPrimary}33;
    will-change: transform;
  }
  .omf-bg {
    position: absolute;
    inset: 0;
    ${bgLayerCss}
    will-change: transform;
  }
  .omf-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, rgba(9,9,11,0) 45%, rgba(9,9,11,0.58) 74%, rgba(9,9,11,0.92) 100%);
    pointer-events: none;
    z-index: 2;
  }
  .omf-content {
    position: absolute;
    inset-inline: 0;
    bottom: 0;
    padding: 22px;
    z-index: 3;
    color: #fafafa;
  }
  .omf-accent {
    display: block;
    width: 48px;
    height: 4px;
    border-radius: 999px;
    background: ${accentPrimary};
    margin-bottom: 10px;
  }
  .omf-title {
    margin: 0 0 6px;
    font-size: clamp(1.25rem, 4vw, 1.9rem);
    font-weight: 800;
    line-height: 1.15;
    letter-spacing: -0.02em;
  }
  .omf-sub {
    margin: 0;
    font-size: 0.88rem;
    color: rgba(228, 228, 231, 0.9);
    line-height: 1.4;
  }${presetCss}${vfxCss}${waveCss}
</style>`;
}
