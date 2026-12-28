import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import {
  CaptionAnimationStyle,
  ReelVfxOptions,
  SceneTransitionEffect,
  VideoAspectRatio,
  VideoScene,
} from '../types/studio';

export const VIDEO_ASPECT_DIMENSIONS: Record<
  VideoAspectRatio,
  { width: number; height: number; label: string; bitrate: number }
> = {
  '9:16': { width: 720, height: 1280, label: '9:16 Reels / Shorts', bitrate: 4_500_000 },
  '16:9': { width: 1280, height: 720, label: '16:9 YouTube HD', bitrate: 5_500_000 },
  '1:1': { width: 720, height: 720, label: '1:1 Square Feed', bitrate: 4_000_000 },
};

export const MAX_TOTAL_VIDEO_DURATION_SEC = 60;
export const MAX_REEL_SCENES = 6;
export const DEFAULT_VIDEO_FPS = 60;

export const DEFAULT_REEL_VFX: ReelVfxOptions = {
  goldenParticles: true,
  filmGrain: false,
  vignette: true,
  warmLightLeak: false,
};

export const CAPTION_ANIMATION_OPTIONS: Array<{
  id: CaptionAnimationStyle;
  label: string;
}> = [
  { id: 'word_pop', label: 'Word-Highlight Pop (Karaoke)' },
  { id: 'typewriter', label: 'Typewriter Reveal' },
  { id: 'fade_slide', label: 'Fade-Slide Smooth' },
  { id: 'none', label: 'Static Clean' },
];

export const SCENE_TRANSITION_OPTIONS: Array<{
  id: SceneTransitionEffect;
  label: string;
}> = [
  { id: 'crossfade', label: 'Crossfade' },
  { id: 'zoom_blur', label: 'Zoom-Blur' },
  { id: 'slide_up', label: 'Slide-Up' },
];

export const KEN_BURNS_OPTIONS: Array<{
  id: VideoScene['transition'];
  label: string;
}> = [
  { id: 'zoom_in', label: 'Zoom In' },
  { id: 'zoom_out', label: 'Zoom Out' },
  { id: 'pan_left', label: 'Pan Left' },
  { id: 'pan_right', label: 'Pan Right' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'fade', label: 'Smooth Fade' },
  { id: 'slide_up', label: 'Slide Up Text' },
];

export const VIDEO_GRADIENTS: Record<
  string,
  { label: string; stops: [string, string]; mid: string; accent: string; particle: string }
> = {
  emerald: {
    label: 'Emerald Studio',
    stops: ['#042f2e', '#05080c'],
    mid: '#064e3b',
    accent: 'rgba(16, 185, 129, 0.34)',
    particle: 'rgba(167, 243, 208, 0.55)',
  },
  obsidian: {
    label: 'Obsidian Dark',
    stops: ['#18181b', '#050507'],
    mid: '#27272a',
    accent: 'rgba(161, 161, 170, 0.26)',
    particle: 'rgba(228, 228, 231, 0.48)',
  },
  slate: {
    label: 'Midnight Slate',
    stops: ['#0f172a', '#030712'],
    mid: '#1e3a5f',
    accent: 'rgba(56, 189, 248, 0.32)',
    particle: 'rgba(186, 230, 253, 0.55)',
  },
  amber: {
    label: 'Warm Sunset',
    stops: ['#451a03', '#09070a'],
    mid: '#7c2d12',
    accent: 'rgba(251, 191, 36, 0.32)',
    particle: 'rgba(253, 230, 138, 0.52)',
  },
  indigo: {
    label: 'Deep Indigo',
    stops: ['#1e1b4b', '#050510'],
    mid: '#312e81',
    accent: 'rgba(129, 140, 248, 0.36)',
    particle: 'rgba(199, 210, 254, 0.55)',
  },
};

export interface LoadedSceneAsset {
  sceneId: string;
  bitmap?: ImageBitmap;
  image?: HTMLImageElement;
  video?: HTMLVideoElement;
  objectUrl?: string;
}

export function releaseLoadedSceneAssets(map: Map<string, LoadedSceneAsset>): void {
  map.forEach((asset) => {
    try {
      asset.bitmap?.close();
    } catch {
      // Ignore already-closed bitmap
    }
    if (asset.objectUrl) {
      try {
        URL.revokeObjectURL(asset.objectUrl);
      } catch {
        // Ignore already-revoked blob URL
      }
    }
  });
}

export function isWebCodecsMp4Supported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.VideoEncoder === 'function' &&
    typeof window.VideoFrame === 'function'
  );
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function easeOutCubic(x: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
}

function hashSceneSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededUnit(seed: number, index: number): number {
  const x = Math.sin(seed * 0.00017 + index * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Rich animated procedural cosmic/cinematic backdrop (Zero Blank Frames Guarantee):
 * Multi-stop gradient, drifting cosmic nebula glow, sweeping diagonal light rays,
 * deterministic bokeh particles, and subtle decorative frame.
 */
function drawProceduralCosmicBackdrop(
  ctx: CanvasRenderingContext2D,
  scene: VideoScene,
  width: number,
  height: number,
  localTimeSec: number,
  progress: number,
): void {
  const gradMeta = VIDEO_GRADIENTS[scene.gradientId] || VIDEO_GRADIENTS.emerald;
  const seed = hashSceneSeed(scene.id || scene.title || 'scene');

  // 1. Multi-stop diagonal cosmic gradient
  const driftX = Math.sin(localTimeSec * 0.45 + (seed % 7)) * width * 0.08;
  const driftY = Math.cos(localTimeSec * 0.35 + (seed % 5)) * height * 0.06;
  const bg = ctx.createLinearGradient(driftX, 0, width - driftX, height);
  bg.addColorStop(0, gradMeta.stops[0]);
  bg.addColorStop(0.48, gradMeta.mid);
  bg.addColorStop(1, gradMeta.stops[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 2. Dual moving cosmic nebula glows
  const orb1X = width * (0.28 + 0.16 * Math.sin(progress * Math.PI + (seed % 11)));
  const orb1Y = height * (0.3 + 0.12 * Math.cos(localTimeSec * 0.5)) + driftY * 0.5;
  const orb1 = ctx.createRadialGradient(
    orb1X,
    orb1Y,
    width * 0.02,
    orb1X,
    orb1Y,
    Math.max(width, height) * 0.58,
  );
  orb1.addColorStop(0, gradMeta.accent);
  orb1.addColorStop(0.55, 'rgba(15, 23, 42, 0.12)');
  orb1.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, width, height);

  const orb2X = width * (0.76 - 0.14 * Math.cos(progress * Math.PI * 0.9 + (seed % 13)));
  const orb2Y = height * (0.68 - 0.1 * Math.sin(localTimeSec * 0.4));
  const orb2 = ctx.createRadialGradient(
    orb2X,
    orb2Y,
    width * 0.01,
    orb2X,
    orb2Y,
    Math.max(width, height) * 0.5,
  );
  orb2.addColorStop(0, 'rgba(255, 255, 255, 0.1)');
  orb2.addColorStop(0.5, gradMeta.accent);
  orb2.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, width, height);

  // 3. Sweeping diagonal light rays
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-0.42 + Math.sin(localTimeSec * 0.18) * 0.05);
  const raySpan = Math.max(width, height) * 1.4;
  for (let r = 0; r < 3; r++) {
    const offset = ((r - 1) * width * 0.32) + Math.sin(localTimeSec * 0.4 + r * 2.1) * 54;
    const rayW = width * (0.14 + r * 0.03);
    const rayGrad = ctx.createLinearGradient(offset - rayW, 0, offset + rayW, 0);
    rayGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    rayGrad.addColorStop(0.5, r === 1 ? 'rgba(255, 255, 255, 0.085)' : 'rgba(255, 255, 255, 0.045)');
    rayGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = rayGrad;
    ctx.fillRect(offset - rayW, -raySpan / 2, rayW * 2, raySpan);
  }
  ctx.restore();

  // 4. Deterministic softly glowing cosmic particles (zero flicker)
  ctx.save();
  for (let i = 0; i < 28; i++) {
    const baseX = seededUnit(seed, i * 3 + 1) * width;
    const baseY = seededUnit(seed, i * 3 + 2) * height;
    const speed = 10 + seededUnit(seed, i * 3 + 3) * 26;
    const radius = 1.4 + seededUnit(seed, i * 5 + 7) * 3.4;
    const px = (baseX + Math.sin(localTimeSec * 0.6 + i) * 18 + width) % width;
    const py = (baseY - localTimeSec * speed + height * 4) % height;
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(localTimeSec * 1.4 + i * 1.7));

    ctx.globalAlpha = twinkle * 0.65;
    ctx.fillStyle = i % 3 === 0 ? '#ffffff' : gradMeta.particle;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 5. Subtle cinematic radial vignette
  const vig = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.25,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.78,
  );
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(0, 0, 0, 0.56)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
}

function drawDecorativeStudioFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const inset = Math.round(Math.min(width, height) * 0.04);
  const cornerLen = Math.round(Math.min(width, height) * 0.055);
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);

  // Subtle emerald corner accents
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
  ctx.lineWidth = 3;
  const x1 = inset;
  const y1 = inset;
  const x2 = width - inset;
  const y2 = height - inset;

  ctx.beginPath();
  // Top-left
  ctx.moveTo(x1, y1 + cornerLen);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x1 + cornerLen, y1);
  // Top-right
  ctx.moveTo(x2 - cornerLen, y1);
  ctx.lineTo(x2, y1);
  ctx.lineTo(x2, y1 + cornerLen);
  // Bottom-left
  ctx.moveTo(x1, y2 - cornerLen);
  ctx.lineTo(x1, y2);
  ctx.lineTo(x1 + cornerLen, y2);
  // Bottom-right
  ctx.moveTo(x2 - cornerLen, y2);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x2, y2 - cornerLen);
  ctx.stroke();
  ctx.restore();
}

function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * 60fps Cinematic Canvas VFX Overlays (100% untainted procedural 2D rendering):
 * Golden Floating Particles, Subtle Film Grain, Cinematic Vignette, and Warm Light Leak.
 */
export function drawReelVfxOverlays(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  globalTimeSec: number,
  vfx?: ReelVfxOptions,
): void {
  if (!vfx) return;

  // 1. Golden Floating Particles (bokeh embers drifting gently upward at 60fps)
  if (vfx.goldenParticles) {
    ctx.save();
    for (let i = 0; i < 36; i++) {
      const seedX = seededUnit(9137, i * 3 + 1);
      const seedY = seededUnit(9137, i * 3 + 2);
      const seedSpeed = seededUnit(9137, i * 3 + 3);
      const radius = (1.6 + seededUnit(4211, i * 5 + 2) * 3.8) * (Math.min(width, height) / 720);
      const speedY = 22 + seedSpeed * 44;
      const swayX = Math.sin(globalTimeSec * (0.9 + seedSpeed) + i * 1.9) * 26;
      const px = ((seedX * width + swayX) % width + width) % width;
      const py = ((seedY * height - globalTimeSec * speedY) % height + height) % height;
      const pulse = 0.4 + 0.6 * Math.abs(Math.sin(globalTimeSec * 2.1 + i * 1.3));

      const grad = ctx.createRadialGradient(px, py, 0, px, py, radius * 2.8);
      grad.addColorStop(0, `rgba(254, 240, 138, ${0.85 * pulse})`);
      grad.addColorStop(0.45, `rgba(245, 158, 11, ${0.42 * pulse})`);
      grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, radius * 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 2. Warm Anamorphic Light Leak (sweeping amber/rose flare)
  if (vfx.warmLightLeak) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const leakPulse = 0.55 + 0.45 * Math.sin(globalTimeSec * 1.25);
    const lx = width * (0.14 + 0.14 * Math.sin(globalTimeSec * 0.65));
    const ly = height * (0.18 + 0.1 * Math.cos(globalTimeSec * 0.5));
    const leak1 = ctx.createRadialGradient(lx, ly, 0, lx, ly, Math.max(width, height) * 0.65);
    leak1.addColorStop(0, `rgba(251, 146, 60, ${0.32 * leakPulse})`);
    leak1.addColorStop(0.45, `rgba(244, 63, 94, ${0.14 * leakPulse})`);
    leak1.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = leak1;
    ctx.fillRect(0, 0, width, height);

    const rx = width * (0.88 - 0.1 * Math.cos(globalTimeSec * 0.7));
    const ry = height * (0.78 + 0.08 * Math.sin(globalTimeSec * 0.55));
    const leak2 = ctx.createRadialGradient(rx, ry, 0, rx, ry, Math.max(width, height) * 0.52);
    leak2.addColorStop(0, `rgba(253, 224, 71, ${0.22 * (1.2 - leakPulse * 0.5)})`);
    leak2.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = leak2;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // 3. Subtle 60fps Film Grain (fast procedural film specks — zero lag on mobile)
  if (vfx.filmGrain) {
    ctx.save();
    const frameBucket = Math.floor(globalTimeSec * 24);
    const grainCount = 260;
    for (let i = 0; i < grainCount; i++) {
      const gx = seededUnit(frameBucket * 17 + 31, i * 2 + 1) * width;
      const gy = seededUnit(frameBucket * 29 + 7, i * 2 + 2) * height;
      const bright = i % 2 === 0;
      ctx.fillStyle = bright ? 'rgba(255, 255, 255, 0.085)' : 'rgba(0, 0, 0, 0.11)';
      ctx.fillRect(gx, gy, 2, 2);
    }
    ctx.restore();
  }

  // 4. Cinematic Vignette
  if (vfx.vignette) {
    ctx.save();
    const vig = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.3,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.76,
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(0.7, 'rgba(0, 0, 0, 0.22)');
    vig.addColorStop(1, 'rgba(0, 0, 0, 0.68)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

export interface DrawSceneFrameOptions {
  captionStyle?: CaptionAnimationStyle;
  vfx?: ReelVfxOptions;
  globalTimeSec?: number;
  skipVfx?: boolean;
  skipCaptions?: boolean;
}

/**
 * Draws a single frame of a scene onto an HTML5 Canvas with guaranteed non-blank procedural
 * backdrop, cover-crop Ken Burns zoom/pan framing, animated word-by-word karaoke/typewriter
 * Hindi/English captions, and optional 60fps Cinematic VFX overlays.
 */
export function drawVideoSceneFrame(
  ctx: CanvasRenderingContext2D,
  scene: VideoScene,
  asset: LoadedSceneAsset | undefined,
  width: number,
  height: number,
  localTimeSec: number,
  options?: DrawSceneFrameOptions,
): void {
  const duration = Math.max(0.5, scene.durationSec);
  const progress = Math.max(0, Math.min(1, localTimeSec / duration));
  const smoothProgress =
    progress < 0.5
      ? 2 * progress * progress
      : 1 - Math.pow(-2 * progress + 2, 2) / 2;
  const fadeWindow = Math.min(0.45, duration * 0.25);
  const introT = easeOutCubic(Math.min(1, localTimeSec / Math.max(0.15, fadeWindow)));
  const outroFade =
    localTimeSec > duration - fadeWindow
      ? Math.max(0, (duration - localTimeSec) / Math.max(0.15, fadeWindow))
      : 1;

  // 1. Always render rich animated procedural backdrop first (Zero Blank Frames Guarantee)
  drawProceduralCosmicBackdrop(ctx, scene, width, height, localTimeSec, progress);

  // 2. Background video clip OR decoded ImageBitmap / HTMLImageElement with smooth Ken Burns animations
  const mediaSource =
    asset?.video && asset.video.readyState >= 2 && asset.video.videoWidth > 0
      ? asset.video
      : asset?.bitmap && asset.bitmap.width > 0
        ? asset.bitmap
        : asset?.image && asset.image.naturalWidth > 0
          ? asset.image
          : null;

  if (mediaSource) {
    const srcW =
      mediaSource instanceof HTMLVideoElement
        ? mediaSource.videoWidth || width
        : 'naturalWidth' in mediaSource
          ? mediaSource.naturalWidth
          : mediaSource.width;
    const srcH =
      mediaSource instanceof HTMLVideoElement
        ? mediaSource.videoHeight || height
        : 'naturalHeight' in mediaSource
          ? mediaSource.naturalHeight
          : mediaSource.height;

    const isVideoClip = mediaSource instanceof HTMLVideoElement;
    const motion = scene.transition || 'zoom_in';

    let zoom = 1.04 + smoothProgress * 0.14;
    if (isVideoClip) {
      zoom = 1 + progress * 0.04;
    } else if (motion === 'zoom_in' || motion === 'zoom') {
      zoom = 1.02 + smoothProgress * 0.18;
    } else if (motion === 'zoom_out') {
      zoom = 1.2 - smoothProgress * 0.18;
    } else if (motion === 'pan_left' || motion === 'pan_right') {
      zoom = 1.18;
    } else if (motion === 'pulse') {
      zoom = 1.08 + Math.sin(localTimeSec * Math.PI * 1.15) * 0.06;
    } else {
      zoom = 1.03 + smoothProgress * 0.09;
    }

    const imgRatio = srcW / Math.max(1, srcH);
    const canvasRatio = width / height;
    let drawW = width * zoom;
    let drawH = height * zoom;
    if (imgRatio > canvasRatio) {
      drawW = drawH * imgRatio;
    } else {
      drawH = drawW / imgRatio;
    }

    const maxPanX = Math.max(0, (drawW - width) * 0.46);
    const maxPanY = Math.max(0, (drawH - height) * 0.3);
    let panOffsetX = 0;
    let panOffsetY = 0;

    if (!isVideoClip) {
      if (motion === 'pan_left') {
        panOffsetX = maxPanX * (1 - smoothProgress * 2);
      } else if (motion === 'pan_right') {
        panOffsetX = -maxPanX * (1 - smoothProgress * 2);
      } else if (motion === 'pulse') {
        panOffsetY = Math.cos(localTimeSec * Math.PI * 0.65) * maxPanY * 0.35;
      } else if (motion === 'zoom_in' || motion === 'zoom' || motion === 'zoom_out') {
        const sceneSeed = hashSceneSeed(scene.id || scene.title);
        const dir = sceneSeed % 2 === 0 ? 1 : -1;
        panOffsetX = (smoothProgress - 0.5) * maxPanX * 0.35 * dir;
        panOffsetY = (smoothProgress - 0.5) * maxPanY * 0.25 * -dir;
      }
    }

    const dx = (width - drawW) / 2 + panOffsetX;
    const dy = (height - drawH) / 2 + panOffsetY;

    ctx.save();
    try {
      ctx.drawImage(mediaSource, dx, dy, drawW, drawH);
    } catch {
      // Keep procedural backdrop if media source is momentarily unavailable
    }
    ctx.restore();

    // Legibility gradient scrim
    const scrim = ctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, 'rgba(9, 9, 11, 0.14)');
    scrim.addColorStop(0.55, 'rgba(9, 9, 11, 0.32)');
    scrim.addColorStop(1, 'rgba(9, 9, 11, 0.88)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);
  }

  // Subtle decorative studio frame on every frame
  drawDecorativeStudioFrame(ctx, width, height);

  // 3. Subtle timeline progress bar at bottom edge
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(0, height - 6, width, 6);
  ctx.fillStyle = '#10b981';
  ctx.fillRect(0, height - 6, width * progress, 6);

  // 4. Animated Hindi / English Title & Karaoke/Typewriter/Fade-Slide Captions (skipped inside transition buffers)
  if (!options?.skipCaptions) {
    drawVideoSceneCaptions(ctx, scene, width, height, localTimeSec, {
      captionStyle: options?.captionStyle,
      introT,
      outroFade,
      progress,
    });
  }

  // 5. Optional 60fps Cinematic VFX Overlays
  if (!options?.skipVfx && options?.vfx) {
    drawReelVfxOverlays(
      ctx,
      width,
      height,
      options.globalTimeSec ?? localTimeSec,
      options.vfx,
    );
  }
}

function drawVideoSceneCaptions(
  ctx: CanvasRenderingContext2D,
  scene: VideoScene,
  width: number,
  height: number,
  localTimeSec: number,
  opts: {
    captionStyle?: CaptionAnimationStyle;
    introT: number;
    outroFade: number;
    progress: number;
  },
): void {
  const { introT, outroFade, progress } = opts;
  const titleText = scene.title.trim();
  const subText = scene.subtitle.trim();
  const captionStyle: CaptionAnimationStyle =
    opts.captionStyle ?? scene.captionStyle ?? 'word_pop';

  if (titleText || subText) {
    const padX = Math.round(width * 0.085);
    const maxTextW = width - padX * 2;
    const baseScale = Math.min(width, height) / 720;
    const titleSize = Math.round(52 * baseScale);
    const subSize = Math.round(28 * baseScale);

    const slideOffset =
      captionStyle === 'fade_slide' || scene.transition === 'slide_up'
        ? (1 - introT) * 46
        : (1 - introT) * 16;
    const textAlpha = Math.min(introT, outroFade);

    ctx.save();
    ctx.globalAlpha = textAlpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.82)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;

    const titleFont = `700 ${titleSize}px "Poppins", "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif`;
    const subFont = `600 ${subSize}px "Noto Sans Devanagari", "Poppins", sans-serif`;

    ctx.font = titleFont;
    const titleLines = titleText ? wrapTextLines(ctx, titleText, maxTextW) : [];

    // Prepare subtitle lines depending on caption style
    ctx.font = subFont;
    let displaySubText = subText;
    if (subText && captionStyle === 'typewriter') {
      const revealFrac = Math.min(1, progress / 0.78);
      const chars = Array.from(subText);
      const visibleCount = Math.max(1, Math.round(chars.length * revealFrac));
      const cursor = revealFrac < 0.98 && Math.floor(localTimeSec * 4) % 2 === 0 ? '▍' : '';
      displaySubText = chars.slice(0, visibleCount).join('') + cursor;
    }

    const subLines = displaySubText ? wrapTextLines(ctx, displaySubText, maxTextW) : [];
    const titleLH = Math.round(titleSize * 1.2);
    const subLH = Math.round(subSize * 1.42);
    const gap = titleLines.length > 0 && subLines.length > 0 ? Math.round(20 * baseScale) : 0;
    const blockH = titleLines.length * titleLH + subLines.length * subLH + gap;

    let y = height * 0.72 - blockH / 2 + slideOffset;
    if (y + blockH > height - 52) y = height - blockH - 52;

    // Render Headline
    ctx.fillStyle = '#ffffff';
    ctx.font = titleFont;
    let cursorY = y + titleLH / 2;
    for (const line of titleLines) {
      ctx.fillText(line, width / 2, cursorY, maxTextW);
      cursorY += titleLH;
    }

    // Render Subtitle (Word-Highlight Pop Karaoke OR Typewriter / Fade-Slide / Static)
    if (subLines.length > 0) {
      cursorY += gap - titleLH / 2 + subLH / 2;
      ctx.font = subFont;

      if (captionStyle === 'word_pop') {
        const allWords = subText.split(/\s+/).filter(Boolean);
        const activeWordIdx = Math.min(
          allWords.length - 1,
          Math.floor(progress * allWords.length * 1.04),
        );
        let globalWordCursor = 0;

        for (const line of subLines) {
          const lineWords = line.split(/\s+/).filter(Boolean);
          const spaceW = ctx.measureText(' ').width;
          const wordWidths = lineWords.map((w) => ctx.measureText(w).width);
          const totalLineW =
            wordWidths.reduce((a, b) => a + b, 0) + Math.max(0, lineWords.length - 1) * spaceW;
          let wx = width / 2 - totalLineW / 2;

          for (let wi = 0; wi < lineWords.length; wi++) {
            const word = lineWords[wi];
            const wWidth = wordWidths[wi];
            const isCurrent = globalWordCursor === activeWordIdx;
            const isSpoken = globalWordCursor < activeWordIdx;
            const centerWordX = wx + wWidth / 2;

            ctx.save();
            if (isCurrent) {
              ctx.shadowColor = 'rgba(16, 185, 129, 0.55)';
              ctx.shadowBlur = 14;
              const pillPadX = Math.round(10 * baseScale);
              const pillPadY = Math.round(5 * baseScale);
              drawRoundedPill(
                ctx,
                wx - pillPadX,
                cursorY - subSize * 0.65 - pillPadY,
                wWidth + pillPadX * 2,
                subSize * 1.3 + pillPadY * 2,
                Math.round(10 * baseScale),
              );
              ctx.fillStyle = 'rgba(16, 185, 129, 0.92)';
              ctx.fill();

              ctx.translate(centerWordX, cursorY);
              ctx.scale(1.08, 1.08);
              ctx.fillStyle = '#09090b';
              ctx.shadowColor = 'transparent';
              ctx.fillText(word, 0, 0);
            } else {
              ctx.fillStyle = isSpoken ? '#a7f3d0' : 'rgba(244, 244, 245, 0.85)';
              ctx.fillText(word, centerWordX, cursorY);
            }
            ctx.restore();

            wx += wWidth + spaceW;
            globalWordCursor += 1;
          }
          cursorY += subLH;
        }
      } else {
        ctx.fillStyle = '#a7f3d0';
        for (let li = 0; li < subLines.length; li++) {
          const staggerY =
            captionStyle === 'fade_slide' ? (1 - easeOutCubic(Math.min(1, (localTimeSec - li * 0.12) / 0.45))) * 18 : 0;
          ctx.fillText(subLines[li], width / 2, cursorY + staggerY, maxTextW);
          cursorY += subLH;
        }
      }
    }
    ctx.restore();
  }
}

let transitionBufferA: HTMLCanvasElement | null = null;
let transitionBufferB: HTMLCanvasElement | null = null;
let zoomBlurScratchCanvas: HTMLCanvasElement | null = null;
let zoomBlurScratchCtx: CanvasRenderingContext2D | null = null;

function ensureOffscreenBuffer(
  existing: HTMLCanvasElement | null,
  width: number,
  height: number,
): HTMLCanvasElement {
  const c = existing || document.createElement('canvas');
  if (c.width !== width) c.width = width;
  if (c.height !== height) c.height = height;
  return c;
}

/**
 * Mobile-safe `zoom_blur` transition composite (ZERO `ctx.filter`, ZERO per-frame allocation).
 * Uses a pooled downscaled offscreen scratch canvas (~0.20x–0.55x) upscaled bilinearly back
 * onto the target context so Android/WebView 1080p 60fps MP4 exports never stall on CSS blur.
 */
export function drawZoomBlurTransitionFrame(
  ctx: CanvasRenderingContext2D,
  sourceA: CanvasImageSource,
  sourceB: CanvasImageSource,
  width: number,
  height: number,
  tRaw: number,
  scratchOverride?: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D },
): void {
  const t = Math.max(0, Math.min(1, Number.isFinite(tRaw) ? tRaw : 0));

  const outScale = 1 + t * 0.12;
  ctx.save();
  ctx.globalAlpha = 1 - t;
  ctx.translate(width / 2, height / 2);
  ctx.scale(outScale, outScale);
  ctx.drawImage(sourceA, -width / 2, -height / 2, width, height);
  ctx.restore();

  const inScale = 1.16 - t * 0.16;
  const blurPx = Math.max(0, (1 - t) * 8);
  let drawSource: CanvasImageSource = sourceB;

  if (blurPx > 0.45 && width > 8 && height > 8) {
    let sCanvas: HTMLCanvasElement | null = scratchOverride?.canvas ?? zoomBlurScratchCanvas;
    let sCtx: CanvasRenderingContext2D | null = scratchOverride?.ctx ?? zoomBlurScratchCtx;

    if (!scratchOverride && !sCanvas && typeof document !== 'undefined') {
      zoomBlurScratchCanvas = document.createElement('canvas');
      zoomBlurScratchCtx = zoomBlurScratchCanvas.getContext('2d');
      sCanvas = zoomBlurScratchCanvas;
      sCtx = zoomBlurScratchCtx;
    }

    if (sCanvas && sCtx) {
      const downScale = Math.max(0.2, Math.min(0.55, 1 / (1 + blurPx * 0.45)));
      const sw = Math.max(32, Math.round(width * downScale));
      const sh = Math.max(32, Math.round(height * downScale));
      if (sCanvas.width !== sw) sCanvas.width = sw;
      if (sCanvas.height !== sh) sCanvas.height = sh;

      sCtx.save();
      if (typeof sCtx.setTransform === 'function') {
        sCtx.setTransform(1, 0, 0, 1, 0, 0);
      }
      sCtx.clearRect(0, 0, sw, sh);
      sCtx.imageSmoothingEnabled = true;
      sCtx.drawImage(sourceB, 0, 0, sw, sh);
      sCtx.restore();
      drawSource = sCanvas;
    }
  }

  ctx.save();
  ctx.globalAlpha = t;
  ctx.imageSmoothingEnabled = true;
  ctx.translate(width / 2, height / 2);
  ctx.scale(inScale, inScale);
  ctx.drawImage(drawSource, -width / 2, -height / 2, width, height);
  ctx.restore();
}

/**
 * Full WYSIWYG 60fps Timeline Composite Renderer:
 * Draws scenes with smooth scene-to-scene transitions (Crossfade, Zoom-Blur, Slide-Up),
 * animated karaoke/typewriter captions, and continuous 60fps Cinematic VFX overlays.
 */
export function drawCompositeTimelineFrame(
  ctx: CanvasRenderingContext2D,
  scenes: VideoScene[],
  assets: Map<string, LoadedSceneAsset>,
  width: number,
  height: number,
  elapsedSec: number,
  options?: {
    captionStyle?: CaptionAnimationStyle;
    sceneTransition?: SceneTransitionEffect;
    vfx?: ReelVfxOptions;
  },
): { sceneIndex: number; scene: VideoScene; localSec: number } {
  if (scenes.length === 0) {
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, width, height);
    return {
      sceneIndex: 0,
      scene: {
        id: 'empty',
        title: '',
        subtitle: '',
        durationSec: 1,
        transition: 'zoom_in',
        gradientId: 'emerald',
        imagePrompt: '',
        mediaKind: 'gradient',
      },
      localSec: 0,
    };
  }

  let cursor = 0;
  let activeIndex = scenes.length - 1;
  let localSec = 0;
  for (let i = 0; i < scenes.length; i++) {
    const dur = Math.max(0.5, scenes[i].durationSec);
    if (elapsedSec < cursor + dur || i === scenes.length - 1) {
      activeIndex = i;
      localSec = Math.max(0, Math.min(dur, elapsedSec - cursor));
      break;
    }
    cursor += dur;
  }

  const scene = scenes[activeIndex];
  const asset = assets.get(scene.id);
  const prevScene = activeIndex > 0 ? scenes[activeIndex - 1] : null;
  const transitionWindowSec = prevScene
    ? Math.min(
        0.42,
        Math.max(0.14, prevScene.durationSec * 0.25),
        Math.max(0.14, scene.durationSec * 0.25),
      )
    : 0;
  const activeTransition: SceneTransitionEffect =
    scene.sceneTransition || options?.sceneTransition || 'crossfade';

  if (prevScene && localSec < transitionWindowSec) {
    const prevAsset = assets.get(prevScene.id);
    const t = easeOutCubic(Math.max(0, Math.min(1, localSec / transitionWindowSec)));

    transitionBufferA = ensureOffscreenBuffer(transitionBufferA, width, height);
    transitionBufferB = ensureOffscreenBuffer(transitionBufferB, width, height);
    const ctxA = transitionBufferA.getContext('2d');
    const ctxB = transitionBufferB.getContext('2d');

    if (ctxA && ctxB) {
      // Render both scene buffers WITHOUT captions so captions NEVER ghost or linger across shot cuts
      drawVideoSceneFrame(ctxA, prevScene, prevAsset, width, height, prevScene.durationSec, {
        captionStyle: options?.captionStyle,
        skipVfx: true,
        skipCaptions: true,
      });
      drawVideoSceneFrame(ctxB, scene, asset, width, height, localSec, {
        captionStyle: options?.captionStyle,
        skipVfx: true,
        skipCaptions: true,
      });

      ctx.clearRect(0, 0, width, height);
      if (activeTransition === 'slide_up') {
        const seamY = Math.round(height * (1 - t));
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, seamY);
        ctx.clip();
        ctx.drawImage(transitionBufferA, 0, -height * 0.14 * t, width, height);
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, seamY, width, height - seamY);
        ctx.clip();
        ctx.drawImage(transitionBufferB, 0, seamY, width, height);
        ctx.restore();
      } else if (activeTransition === 'zoom_blur') {
        drawZoomBlurTransitionFrame(ctx, transitionBufferA, transitionBufferB, width, height, t);
      } else {
        // Crossfade
        ctx.drawImage(transitionBufferA, 0, 0, width, height);
        ctx.save();
        ctx.globalAlpha = t;
        ctx.drawImage(transitionBufferB, 0, 0, width, height);
        ctx.restore();
      }

      // Draw active scene's captions ONCE in untransformed Screen-Space HUD (zero previous-shot bleed!)
      const duration = Math.max(0.5, scene.durationSec);
      const progress = Math.max(0, Math.min(1, localSec / duration));
      const captionIntroT = easeOutCubic(Math.min(1, localSec / 0.1));
      drawVideoSceneCaptions(ctx, scene, width, height, localSec, {
        captionStyle: options?.captionStyle,
        introT: captionIntroT,
        outroFade: 1,
        progress,
      });

      if (options?.vfx) {
        drawReelVfxOverlays(ctx, width, height, elapsedSec, options.vfx);
      }
      return { sceneIndex: activeIndex, scene, localSec };
    }
  }

  drawVideoSceneFrame(ctx, scene, asset, width, height, localSec, {
    captionStyle: options?.captionStyle,
    vfx: options?.vfx,
    globalTimeSec: elapsedSec,
  });

  return { sceneIndex: activeIndex, scene, localSec };
}

/**
 * Verifies that drawing `source` onto an offscreen canvas does NOT taint the canvas
 * (prevents `SecurityError: Tainted canvases may not be exported` during MediaRecorder / WebCodecs export).
 */
function isCanvasDrawableUntainted(source: CanvasImageSource): boolean {
  try {
    const probe = document.createElement('canvas');
    probe.width = 2;
    probe.height = 2;
    const pctx = probe.getContext('2d');
    if (!pctx) return false;
    pctx.drawImage(source, 0, 0, 2, 2);
    pctx.getImageData(0, 0, 1, 1);
    return true;
  } catch {
    return false;
  }
}

function loadHtmlImageElement(
  url: string,
  useCrossOrigin: boolean,
  timeoutMs = 14_000,
): Promise<HTMLImageElement | undefined> {
  return new Promise<HTMLImageElement | undefined>((resolve) => {
    const img = new Image();
    if (useCrossOrigin) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => resolve(undefined), timeoutMs);
    img.onload = () => {
      window.clearTimeout(timer);
      if (typeof img.decode === 'function') {
        void img
          .decode()
          .then(() => resolve(img.naturalWidth > 0 ? img : undefined))
          .catch(() => resolve(img.naturalWidth > 0 ? img : undefined));
      } else {
        resolve(img.naturalWidth > 0 ? img : undefined);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(undefined);
    };
    img.src = url;
  });
}

async function fetchBlobToCleanAsset(
  sceneId: string,
  fetchUrl: string,
  timeoutMs = 14_000,
): Promise<LoadedSceneAsset | undefined> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const isLocalUrl = fetchUrl.startsWith('blob:') || fetchUrl.startsWith('data:');
    const resp = await fetch(
      fetchUrl,
      isLocalUrl
        ? { signal: controller.signal }
        : { mode: 'cors', credentials: 'omit', signal: controller.signal },
    );
    if (!resp.ok) return undefined;
    const blob = await resp.blob();
    if (blob.size < 256) return undefined;

    // 1. Prefer decoded ImageBitmap from same-origin blob (guaranteed untainted)
    if (typeof window.createImageBitmap === 'function') {
      try {
        const bitmap = await window.createImageBitmap(blob);
        if (bitmap.width > 0 && bitmap.height > 0 && isCanvasDrawableUntainted(bitmap)) {
          return { sceneId, bitmap };
        }
        bitmap.close();
      } catch {
        // Fall back to same-origin ObjectURL HTMLImageElement below
      }
    }

    // 2. Fallback: same-origin blob: URL -> HTMLImageElement (always untainted)
    const objectUrl = URL.createObjectURL(blob);
    const img = await loadHtmlImageElement(objectUrl, false, 10_000);
    if (img && isCanvasDrawableUntainted(img)) {
      return { sceneId, image: img, objectUrl };
    }
    URL.revokeObjectURL(objectUrl);
    return undefined;
  } catch {
    return undefined;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Loads any local or remote image URL into a 100% untainted Canvas-export-safe asset:
 * 1. Direct `crossOrigin="anonymous"` HTMLImageElement + taint probe
 * 2. Direct CORS `fetch -> blob -> createObjectURL` / `createImageBitmap`
 * 3. Automatic CORS-safe proxy `fetch -> blob -> createObjectURL` fallback if direct canvas drawing is blocked
 */
export async function decodeCorsSafeImageAsset(
  sceneId: string,
  url: string,
): Promise<LoadedSceneAsset | undefined> {
  const cleanedUrl = url.trim();
  if (!cleanedUrl) return undefined;

  const isLocal = cleanedUrl.startsWith('data:') || cleanedUrl.startsWith('blob:');

  // 1. Local data:/blob: URLs or direct CORS fetch -> blob -> ObjectURL / ImageBitmap
  const directBlobAsset = await fetchBlobToCleanAsset(sceneId, cleanedUrl, 13_000);
  if (directBlobAsset) return directBlobAsset;

  // 2. Direct HTMLImageElement with crossOrigin="anonymous" + strict untainted canvas probe
  const crossImg = await loadHtmlImageElement(cleanedUrl, !isLocal, 14_000);
  if (crossImg && isCanvasDrawableUntainted(crossImg)) {
    if (typeof window.createImageBitmap === 'function') {
      try {
        const bitmap = await window.createImageBitmap(crossImg);
        if (bitmap.width > 0 && bitmap.height > 0 && isCanvasDrawableUntainted(bitmap)) {
          return { sceneId, bitmap, image: crossImg };
        }
        bitmap.close();
      } catch {
        // Keep verified untainted HTMLImageElement
      }
    }
    return { sceneId, image: crossImg };
  }

  // 3. Automatic CORS-safe proxy fallback (fetch -> blob -> createObjectURL) for remote URLs whose host blocks CORS
  if (/^https?:\/\//i.test(cleanedUrl)) {
    const strippedProto = cleanedUrl.replace(/^https?:\/\//i, '');
    const proxyUrls = [
      `https://images.weserv.nl/?url=${encodeURIComponent(strippedProto)}&output=png`,
      `https://corsproxy.io/?${encodeURIComponent(cleanedUrl)}`,
    ];
    for (const proxyUrl of proxyUrls) {
      const proxiedAsset = await fetchBlobToCleanAsset(sceneId, proxyUrl, 14_000);
      if (proxiedAsset) return proxiedAsset;
    }
  }

  return undefined;
}

async function decodeImageUrlToAsset(
  sceneId: string,
  url: string,
): Promise<LoadedSceneAsset | undefined> {
  return decodeCorsSafeImageAsset(sceneId, url);
}

export async function preloadSceneAssets(
  scenes: VideoScene[],
  onSlideProgress?: (current: number, total: number, scene: VideoScene) => void,
): Promise<Map<string, LoadedSceneAsset>> {
  const map = new Map<string, LoadedSceneAsset>();

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    onSlideProgress?.(i + 1, scenes.length, scene);

    if (!scene.mediaUrl || scene.mediaKind === 'gradient') continue;

    if (scene.mediaKind === 'image') {
      const decoded = await decodeImageUrlToAsset(scene.id, scene.mediaUrl);
      if (decoded) map.set(scene.id, decoded);
    } else if (scene.mediaKind === 'video') {
      const loadedVid = await new Promise<HTMLVideoElement | undefined>((resolve) => {
        const video = document.createElement('video');
        video.crossOrigin = 'anonymous';
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        const timer = window.setTimeout(() => resolve(undefined), 12_000);
        video.onloadeddata = () => {
          window.clearTimeout(timer);
          resolve(video.videoWidth > 0 && video.videoHeight > 0 ? video : undefined);
        };
        video.onerror = () => {
          window.clearTimeout(timer);
          resolve(undefined);
        };
        video.src = scene.mediaUrl!;
        video.load();
      });
      if (loadedVid) map.set(scene.id, { sceneId: scene.id, video: loadedVid });
    }
  }

  return map;
}

async function seekVideoElement(video: HTMLVideoElement, targetSec: number): Promise<void> {
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
  const clamped = targetSec % duration;
  if (Math.abs(video.currentTime - clamped) < 0.025) return;
  await new Promise<void>((resolve) => {
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    };
    video.addEventListener('seeked', onSeeked, { once: true });
    video.currentTime = clamped;
    window.setTimeout(() => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    }, 350);
  });
}

async function synthesizeAmbientTrackBuffer(durationSec: number, sampleRate = 44100): Promise<AudioBuffer> {
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  const length = Math.max(1, Math.ceil(durationSec * sampleRate));
  const offline = new OfflineCtx(2, length, sampleRate);

  const master = offline.createGain();
  master.gain.setValueAtTime(0.001, 0);
  master.gain.exponentialRampToValueAtTime(0.11, Math.min(0.8, durationSec * 0.25));
  master.gain.setValueAtTime(0.11, Math.max(0.8, durationSec - 0.9));
  master.gain.exponentialRampToValueAtTime(0.001, durationSec);
  master.connect(offline.destination);

  const chord = [130.81, 196.0, 246.94, 329.63];
  for (const freq of chord) {
    const osc = offline.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    osc.connect(master);
    osc.start(0);
    osc.stop(durationSec);
  }

  return offline.startRendering();
}

async function decodeExternalAudioBlob(blob: Blob): Promise<AudioBuffer | null> {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
      return buf;
    } finally {
      void ctx.close();
    }
  } catch {
    return null;
  }
}

export async function decodeAudioDurationSec(blob: Blob): Promise<number | null> {
  const buf = await decodeExternalAudioBlob(blob);
  if (buf && Number.isFinite(buf.duration) && buf.duration > 0) {
    return buf.duration;
  }
  return await new Promise<number | null>((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = document.createElement('audio');
    const cleanup = () => URL.revokeObjectURL(url);
    const timer = window.setTimeout(() => {
      cleanup();
      resolve(null);
    }, 5000);
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null;
      cleanup();
      resolve(dur);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(null);
    };
    audio.src = url;
  });
}

export interface RenderMp4Options {
  scenes: VideoScene[];
  aspect: VideoAspectRatio;
  fps?: number;
  audioBlob?: Blob | null;
  includeAmbientBed?: boolean;
  captionStyle?: CaptionAnimationStyle;
  sceneTransition?: SceneTransitionEffect;
  vfx?: ReelVfxOptions;
  /** Prefer live canvas.captureStream() + MediaRecorder with Web Audio mixing, or hardware WebCodecs .mp4 */
  preferMediaRecorder?: boolean;
  signal?: AbortSignal;
  onProgress?: (frame: number, totalFrames: number, phase: string) => void;
}

export interface RenderMp4Result {
  blob: Blob;
  mimeType: string;
  extension: 'mp4' | 'webm';
  engineUsed: 'webcodecs_mp4' | 'mediarecorder_fallback';
  durationSec: number;
  fps: number;
  width: number;
  height: number;
}

/**
 * Browser-native 60fps Reel / Animation Exporter via HTML5 Canvas (`canvas.captureStream(60)`)
 * + Web Audio API + `MediaRecorder` with optional WebCodecs H.264/AAC fast-path.
 */
export async function renderStoryboardToMp4(options: RenderMp4Options): Promise<RenderMp4Result> {
  const {
    scenes,
    aspect,
    audioBlob,
    includeAmbientBed,
    captionStyle = 'word_pop',
    sceneTransition = 'crossfade',
    vfx,
    preferMediaRecorder = true,
    signal,
    onProgress,
  } = options;
  const fps = Math.max(24, options.fps || DEFAULT_VIDEO_FPS);
  const dims = VIDEO_ASPECT_DIMENSIONS[aspect];

  const totalDuration = Math.min(
    MAX_TOTAL_VIDEO_DURATION_SEC,
    scenes.reduce((acc, s) => acc + Math.max(0.5, s.durationSec), 0),
  );
  const totalFrames = Math.max(1, Math.round(totalDuration * fps));

  onProgress?.(0, totalFrames, `Loading visual 1/${scenes.length}...`);
  const assets = await preloadSceneAssets(scenes, (current, total) => {
    onProgress?.(0, totalFrames, `Loading visual ${current}/${total}...`);
  });

  try {
    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');

    // Prepare optional audio buffer (Voice Studio take / uploaded .mp3 audio OR offline ambient bed)
    let audioBuffer: AudioBuffer | null = null;
    if (audioBlob) {
      onProgress?.(0, totalFrames, 'Decoding audio track...');
      audioBuffer = await decodeExternalAudioBlob(audioBlob);
    } else if (includeAmbientBed) {
      onProgress?.(0, totalFrames, 'Synthesizing studio audio track...');
      audioBuffer = await synthesizeAmbientTrackBuffer(totalDuration);
    }

    const canUseMediaRecorder =
      typeof window.MediaRecorder !== 'undefined' && typeof canvas.captureStream === 'function';

    // Primary WebCodecs path (when explicitly requested or MediaRecorder unavailable) with automatic catch fallback
    if (!preferMediaRecorder && isWebCodecsMp4Supported()) {
      try {
    const canEncodeAudio =
      Boolean(audioBuffer) &&
      typeof window.AudioEncoder === 'function' &&
      typeof window.AudioData === 'function';

    let useAudioTrack = false;
    if (canEncodeAudio && audioBuffer) {
      try {
        const support = await window.AudioEncoder.isConfigSupported({
          codec: 'mp4a.40.2',
          numberOfChannels: Math.min(2, audioBuffer.numberOfChannels),
          sampleRate: audioBuffer.sampleRate,
          bitrate: 128_000,
        });
        useAudioTrack = Boolean(support.supported);
      } catch {
        useAudioTrack = false;
      }
    }

    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width: dims.width,
        height: dims.height,
      },
      ...(useAudioTrack && audioBuffer
        ? {
            audio: {
              codec: 'aac',
              numberOfChannels: Math.min(2, audioBuffer.numberOfChannels),
              sampleRate: audioBuffer.sampleRate,
            },
          }
        : {}),
      fastStart: 'in-memory',
    });

    let encoderErr: Error | null = null;
    const videoEncoder = new window.VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encoderErr = err instanceof Error ? err : new Error(String(err));
      },
    });

    const avcCodecs = ['avc1.42001f', 'avc1.4d002a', 'avc1.640028'];
    let chosenCodec = avcCodecs[0];
    for (const c of avcCodecs) {
      try {
        const check = await window.VideoEncoder.isConfigSupported({
          codec: c,
          width: dims.width,
          height: dims.height,
          bitrate: dims.bitrate,
          framerate: fps,
        });
        if (check.supported) {
          chosenCodec = c;
          break;
        }
      } catch {
        // try next profile
      }
    }

    videoEncoder.configure({
      codec: chosenCodec,
      width: dims.width,
      height: dims.height,
      bitrate: dims.bitrate,
      framerate: fps,
    });

    // Encode 60fps Video Frames via unified composite timeline renderer (transitions + karaoke captions + VFX)
    for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
      if (signal?.aborted) {
        videoEncoder.close();
        throw new Error('Video rendering cancelled.');
      }
      if (encoderErr) {
        videoEncoder.close();
        throw encoderErr;
      }

      const elapsedSec = frameIndex / fps;
      const { scene, localSec } = drawCompositeTimelineFrame(
        ctx,
        scenes,
        assets,
        dims.width,
        dims.height,
        elapsedSec,
        { captionStyle, sceneTransition, vfx },
      );
      const asset = assets.get(scene.id);
      if (asset?.video) {
        await seekVideoElement(asset.video, localSec);
        drawCompositeTimelineFrame(ctx, scenes, assets, dims.width, dims.height, elapsedSec, {
          captionStyle,
          sceneTransition,
          vfx,
        });
      }

      const timestampUs = Math.round((frameIndex * 1_000_000) / fps);
      const durationUs = Math.round(1_000_000 / fps);
      const videoFrame = new window.VideoFrame(canvas, {
        timestamp: timestampUs,
        duration: durationUs,
      });

      videoEncoder.encode(videoFrame, { keyFrame: frameIndex % (fps * 2) === 0 });
      videoFrame.close();

      if (videoEncoder.encodeQueueSize > 10) {
        await videoEncoder.flush();
      }

      if ((frameIndex + 1) % 6 === 0 || frameIndex + 1 === totalFrames) {
        onProgress?.(
          frameIndex + 1,
          totalFrames,
          `Encoding ${fps}fps H.264 frame ${frameIndex + 1} / ${totalFrames}`,
        );
        await new Promise((r) => window.setTimeout(r, 0));
      }
    }

    onProgress?.(totalFrames, totalFrames, 'Finalizing H.264 video stream...');
    await videoEncoder.flush();
    videoEncoder.close();

    // Encode Audio Track (AAC) if available and supported
    if (useAudioTrack && audioBuffer) {
      onProgress?.(totalFrames, totalFrames, 'Encoding AAC audio track...');
      const channels = Math.min(2, audioBuffer.numberOfChannels);
      const sampleRate = audioBuffer.sampleRate;
      const maxSamples = Math.min(audioBuffer.length, Math.floor(totalDuration * sampleRate));

      const audioEncoder = new window.AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: () => {
          // Non-fatal audio encode error
        },
      });
      audioEncoder.configure({
        codec: 'mp4a.40.2',
        numberOfChannels: channels,
        sampleRate,
        bitrate: 128_000,
      });

      const chunkSize = 4096;
      for (let offset = 0; offset < maxSamples; offset += chunkSize) {
        if (signal?.aborted) {
          audioEncoder.close();
          throw new Error('Video rendering cancelled.');
        }
        const framesInChunk = Math.min(chunkSize, maxSamples - offset);
        const planar = new Float32Array(framesInChunk * channels);
        for (let ch = 0; ch < channels; ch++) {
          const chData = audioBuffer.getChannelData(ch);
          planar.set(chData.subarray(offset, offset + framesInChunk), ch * framesInChunk);
        }
        const audioData = new window.AudioData({
          format: 'f32-planar',
          sampleRate,
          numberOfFrames: framesInChunk,
          numberOfChannels: channels,
          timestamp: Math.round((offset / sampleRate) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();
      }
      await audioEncoder.flush();
      audioEncoder.close();
    }

        muxer.finalize();
        const mp4Blob = new Blob([target.buffer], { type: 'video/mp4' });
        return {
          blob: mp4Blob,
          mimeType: 'video/mp4',
          extension: 'mp4',
          engineUsed: 'webcodecs_mp4',
          durationSec: totalDuration,
          fps,
          width: dims.width,
          height: dims.height,
        };
      } catch (webCodecsErr) {
        if (signal?.aborted) throw new Error('Video rendering cancelled.');
        if (!canUseMediaRecorder) throw webCodecsErr;
        // Automatically fall through to audio-synced canvas.captureStream() + MediaRecorder below
      }
    }

    // Browser-native canvas.captureStream() + Web Audio API synced audio + MediaRecorder exporter
    if (!canUseMediaRecorder) {
      throw new Error(
        'Neither MediaRecorder canvas capture nor WebCodecs is supported in this browser.',
      );
    }

    onProgress?.(0, totalFrames, 'Recording animated canvas with synced audio...');
    const canvasStream = canvas.captureStream(fps);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    let liveAudioCtx: AudioContext | null = null;
    let audioSourceNode: AudioBufferSourceNode | null = null;

    if (audioBuffer) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        liveAudioCtx = new AudioCtx();
        if (liveAudioCtx.state === 'suspended') {
          await liveAudioCtx.resume();
        }
        const dest = liveAudioCtx.createMediaStreamDestination();
        audioSourceNode = liveAudioCtx.createBufferSource();
        audioSourceNode.buffer = audioBuffer;
        audioSourceNode.connect(dest);
        dest.stream.getAudioTracks().forEach((t) => tracks.push(t));
      } catch {
        // Proceed with video-only stream if browser restricts Web Audio MediaStreamDestination
      }
    }

    const combinedStream = new MediaStream(tracks);
    const preferredMimes = [
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp9',
      'video/webm',
    ];
    const mimeType =
      preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

    const recorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond: dims.bitrate,
    });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const stopped = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      recorder.onerror = () => reject(new Error('MediaRecorder encountered an encoding error.'));
    });

    // Draw frame 0 via unified composite renderer so frame 0 is never black
    drawCompositeTimelineFrame(ctx, scenes, assets, dims.width, dims.height, 0, {
      captionStyle,
      sceneTransition,
      vfx,
    });

    recorder.start(250);
    if (audioSourceNode) {
      try {
        audioSourceNode.start(0);
      } catch {
        // ignore audio start race
      }
    }

    const startMs = performance.now();
    try {
      await new Promise<void>((resolve, reject) => {
        let rafId = 0;
        let lastProgressAt = 0;
        let lastFrameAt = 0;
        const minFrameIntervalMs = fps >= 60 ? 0 : Math.floor(1000 / Math.max(15, fps));
        const videoTrack = canvasStream.getVideoTracks()[0] as
          | (MediaStreamTrack & { requestFrame?: () => void })
          | undefined;

        const step = (now: number) => {
          if (signal?.aborted) {
            reject(new Error('Video rendering cancelled.'));
            return;
          }
          const elapsedSec = (now - startMs) / 1000;
          const clampedElapsed = Math.min(totalDuration, Math.max(0, elapsedSec));

          if (
            minFrameIntervalMs === 0 ||
            now - lastFrameAt >= minFrameIntervalMs - 1 ||
            elapsedSec >= totalDuration ||
            lastFrameAt === 0
          ) {
            lastFrameAt = now;
            const { scene, sceneIndex, localSec } = drawCompositeTimelineFrame(
              ctx,
              scenes,
              assets,
              dims.width,
              dims.height,
              clampedElapsed,
              { captionStyle, sceneTransition, vfx },
            );
            const asset = assets.get(scene.id);
            if (asset?.video && asset.video.readyState >= 2) {
              const vDur =
                Number.isFinite(asset.video.duration) && asset.video.duration > 0
                  ? asset.video.duration
                  : 10;
              const target = localSec % vDur;
              if (Math.abs(asset.video.currentTime - target) > 0.15) {
                asset.video.currentTime = target;
              }
            }

            if (typeof videoTrack?.requestFrame === 'function') {
              try {
                videoTrack.requestFrame();
              } catch {
                // ignore unsupported track requestFrame
              }
            }

            if (now - lastProgressAt >= 100 || elapsedSec >= totalDuration) {
              lastProgressAt = now;
              const currentFrame = Math.min(totalFrames, Math.round(clampedElapsed * fps));
              onProgress?.(
                currentFrame,
                totalFrames,
                `Recording ${fps}fps Scene ${sceneIndex + 1}/${scenes.length}: ${scene.title || 'Untitled'} (${clampedElapsed.toFixed(1)}s / ${totalDuration.toFixed(1)}s)`,
              );
            }
          }

          if (elapsedSec >= totalDuration) {
            resolve();
            return;
          }
          rafId = window.requestAnimationFrame(step);
        };

        rafId = window.requestAnimationFrame(step);

        signal?.addEventListener(
          'abort',
          () => {
            window.cancelAnimationFrame(rafId);
            reject(new Error('Video rendering cancelled.'));
          },
          { once: true },
        );
      });
    } finally {
      if (audioSourceNode) {
        try {
          audioSourceNode.stop();
        } catch {
          // ignore
        }
      }
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      combinedStream.getTracks().forEach((t) => t.stop());
      if (liveAudioCtx && liveAudioCtx.state !== 'closed') {
        void liveAudioCtx.close();
      }
    }

    const recordedBlob = await stopped;
    const isMp4 = mimeType.includes('mp4');
    return {
      blob: recordedBlob,
      mimeType,
      extension: isMp4 ? 'mp4' : 'webm',
      engineUsed: 'mediarecorder_fallback',
      durationSec: totalDuration,
      fps,
      width: dims.width,
      height: dims.height,
    };
  } finally {
    releaseLoadedSceneAssets(assets);
  }
}
