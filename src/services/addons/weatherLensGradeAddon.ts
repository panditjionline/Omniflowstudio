/**
 * OmniFlow Phase 3 Optional Add-On: Physics Weather, Camera Lens & Color Grading
 *
 * Mobile-first, seek-exact, zero-mutable-state helpers:
 * 1. Upgraded particle emitter renderer (`shape: "line" | "glow"`, `turbulence`, `trailLength`, `gravity`, `vx`, `vy`)
 *    - Zero `shadowBlur`
 *    - Batched `beginPath()` + single `stroke()` for rain/lines
 *    - Cached radial-gradient sprite stamp for glow particles
 *    - Per-emitter mobile cap (`<= 140` particles)
 * 2. Explicit camera lens `shake: { amp, freq, startT, endT }` pure matrix offset (`tx`, `ty`, `rotRad`)
 * 3. `depthOfField: { focalY, blurAmount }` band mask on reusable quarter-res (`0.25x`) offscreen scratch canvas (blur `<= 6px`)
 * 4. Optional `colorGrading: { contrast, saturation, brightness, vignette, tintHex, tintOpacity }`
 *    - Fast composite tint/vignette
 *    - Filter pass (`contrast`/`saturation`/`brightness`) runs ONLY when any value differs from `1.0`
 */

import {
  BlueprintAddonCameraShake,
  BlueprintAddonColorGrading,
  BlueprintAddonDof,
  OPTIONAL_ADDON_BOUNDS,
  runAddonSafe,
} from './addonRegistry';

export const MAX_MOBILE_ADDON_PARTICLES = 140;
const GLOW_STAMP_SIZE = 64;
const MAX_GLOW_STAMP_CACHE = 12;
const HEX_6_RE = /^#[0-9a-fA-F]{6}$/;

export interface ExtendedParticleEmitterLike {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  count?: number;
  rate?: number;
  shape?: string;
  vx?: number;
  vy?: number;
  wind?: number;
  gravity?: number;
  turbulence?: number;
  trailLength?: number;
  size?: number;
  color?: string;
  secondaryColor?: string;
  opacity?: number;
  lifeSec?: number;
}

export interface CameraShakeOffset {
  x: number;
  y: number;
  rotRad: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function isFiniteNum(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

function detHash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

const HEX_3_RE = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/;
const RGB_RGBA_RE = /^rgba?\(\s*([0-9]+(?:\.[0-9]+)?)\s*,\s*([0-9]+(?:\.[0-9]+)?)\s*,\s*([0-9]+(?:\.[0-9]+)?)(?:\s*,\s*[0-9]+(?:\.[0-9]+)?)?\s*\)$/i;

function byteToHex2(n: number): string {
  return clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0').toUpperCase();
}

/**
 * Normalizes `#RGB`, `#RRGGBB`, `rgb(...)`, or `rgba(...)` into uppercase `#RRGGBB`.
 */
export function normalizeCssColorToHex6(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim();
  if (!s) return undefined;
  if (HEX_6_RE.test(s)) return s.toUpperCase();
  const h3 = s.match(HEX_3_RE);
  if (h3) {
    return `#${h3[1]}${h3[1]}${h3[2]}${h3[2]}${h3[3]}${h3[3]}`.toUpperCase();
  }
  const rgb = s.match(RGB_RGBA_RE);
  if (rgb) {
    return `#${byteToHex2(Number(rgb[1]))}${byteToHex2(Number(rgb[2]))}${byteToHex2(Number(rgb[3]))}`;
  }
  return undefined;
}

function createScratchCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return canvas;
}

// ---------------------------------------------------------------------------
// 1. Upgraded Particle Emitters (`line` / `glow` / `turbulence` / `trailLength`)
// ---------------------------------------------------------------------------

const glowStampCache = new Map<string, HTMLCanvasElement>();

function getGlowSpriteStamp(hexColor: string): HTMLCanvasElement | null {
  const key = (hexColor || '#FFFFFF').trim().toUpperCase();
  const cached = glowStampCache.get(key);
  if (cached) return cached;

  const stamp = createScratchCanvas(GLOW_STAMP_SIZE, GLOW_STAMP_SIZE);
  if (!stamp) return null;
  const sctx = stamp.getContext('2d');
  if (!sctx) return null;

  const half = GLOW_STAMP_SIZE * 0.5;
  const grad = sctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, key);
  grad.addColorStop(0.32, key);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  sctx.globalAlpha = 0.95;
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, GLOW_STAMP_SIZE, GLOW_STAMP_SIZE);

  if (glowStampCache.size >= MAX_GLOW_STAMP_CACHE) {
    const oldest = glowStampCache.keys().next().value;
    if (oldest) glowStampCache.delete(oldest);
  }
  glowStampCache.set(key, stamp);
  return stamp;
}

export function hasExtendedParticleEmitterAddon(emitter: ExtendedParticleEmitterLike | undefined): boolean {
  if (!emitter || typeof emitter !== 'object') return false;
  const shape = typeof emitter.shape === 'string' ? emitter.shape.trim().toLowerCase() : '';
  if (shape === 'line' || shape === 'glow') return true;
  if (isFiniteNum(emitter.turbulence) && emitter.turbulence > 0) return true;
  if (isFiniteNum(emitter.trailLength) && emitter.trailLength > 0) return true;
  return false;
}

export interface ParticleStateResult {
  px: number;
  py: number;
  vx: number;
  vy: number;
  age: number;
  u: number;
}

/**
 * Pure deterministic seek-exact particle kinematics with optional turbulence.
 */
export function computeDeterministicParticleState(params: {
  seed: number;
  globalSec: number;
  lifeSec: number;
  ox: number;
  oy: number;
  spanW: number;
  spanH: number;
  vxBase: number;
  vyBase: number;
  wind: number;
  gravity: number;
  turbulence: number;
}): ParticleStateResult {
  const { seed, globalSec, lifeSec, ox, oy, spanW, spanH, vxBase, vyBase, wind, gravity, turbulence } = params;
  const phaseOffset = detHash(seed + 1.1) * lifeSec;
  const age = (((globalSec + phaseOffset) % lifeSec) + lifeSec) % lifeSec;
  const u = age / lifeSec;

  const sx = ox + (detHash(seed + 2.3) - 0.5) * spanW;
  const sy = oy + (detHash(seed + 3.7) - 0.5) * spanH;
  const vx = vxBase * (0.7 + detHash(seed + 4.9) * 0.6);
  const vy = vyBase * (0.75 + detHash(seed + 6.3) * 0.5);

  const turb = clamp(turbulence, 0, OPTIONAL_ADDON_BOUNDS.particles.turbulence.max);
  const turbFreq = 2.1 + detHash(seed + 11.3) * 2.4;
  const turbAmp = turb * 28;
  const tx = turb > 0 ? Math.sin(age * turbFreq + seed * 0.7) * turbAmp : 0;
  const ty = turb > 0 ? Math.cos(age * (turbFreq * 0.85) + seed * 1.1) * turbAmp * 0.35 : 0;

  const px = sx + vx * age + 0.5 * wind * age * age + tx;
  const py = sy + vy * age + 0.5 * gravity * age * age + ty;

  const instVx = vx + wind * age + (turb > 0 ? Math.cos(age * turbFreq + seed * 0.7) * turbAmp * turbFreq : 0);
  const instVy = vy + gravity * age;

  return { px, py, vx: instVx, vy: instVy, age, u };
}

/**
 * Renders Phase 3 extended particle emitters (`line`, `glow`, or `turbulence`/`trailLength`).
 * Returns `true` if handled; `false` when caller should run legacy renderer.
 */
export function drawExtendedParticleEmitter(
  ctx: CanvasRenderingContext2D,
  opts: {
    emitter: ExtendedParticleEmitterLike;
    emitterIndex: number;
    width: number;
    height: number;
    globalSec: number;
    accent: string;
    opacityMultiplier?: number;
    headerAlphaAtten?: (py: number) => number;
  },
): boolean {
  const { emitter, emitterIndex, width, height, globalSec, accent, opacityMultiplier = 1, headerAlphaAtten } = opts;
  if (!hasExtendedParticleEmitterAddon(emitter)) return false;

  const handled = runAddonSafe<boolean>(
    'weatherParticleEmitter',
    () => {
      const shape = typeof emitter.shape === 'string' ? emitter.shape.trim().toLowerCase() : 'line';
      const rawCount = Math.round(emitter.count ?? emitter.rate ?? 32);
      const count = clamp(isFiniteNum(rawCount) ? rawCount : 32, 1, MAX_MOBILE_ADDON_PARTICLES);
      const lifeSec = clamp(isFiniteNum(emitter.lifeSec) ? emitter.lifeSec : 2.6, 0.4, 12);

      const normCoord = (val: unknown, fallback: number, maxFrac: number): number => {
        if (!isFiniteNum(val)) return fallback;
        if (Math.abs(val) > 2.0) return clamp(val / 100, 0, maxFrac);
        return clamp(val, -0.5, maxFrac);
      };
      const rawOx = normCoord(emitter.x, 0.5, 1.5);
      const rawOy = normCoord(emitter.y, 0.5, 1.5);
      const rawSpanW = isFiniteNum(emitter.width)
        ? Math.abs(emitter.width) > 2.0
          ? clamp(emitter.width / 100, 0.05, 2.0)
          : clamp(emitter.width, 0.05, 2.0)
        : 1.0;
      const rawSpanH = isFiniteNum(emitter.height)
        ? Math.abs(emitter.height) > 2.0
          ? clamp(emitter.height / 100, 0.05, 2.0)
          : clamp(emitter.height, 0.05, 2.0)
        : 1.0;

      const ox = rawOx * width;
      const oy = rawOy * height;
      const spanW = Math.max(24, rawSpanW * width);
      const spanH = Math.max(24, rawSpanH * height);
      const resScale = clamp(Math.min(width, height) / 540, 0.75, 2.2);

      const vxBase = (isFiniteNum(emitter.vx) ? emitter.vx : 0) * width * 0.25;
      const vyBase = (isFiniteNum(emitter.vy) ? emitter.vy : 0.65) * height * 0.25;
      const wind = (isFiniteNum(emitter.wind) ? emitter.wind : 0) * width * 0.14;
      const gravity = (isFiniteNum(emitter.gravity) ? emitter.gravity : 0.3) * height * 0.16;
      const isLine = shape === 'line';
      const travelX = Math.abs(vxBase) * lifeSec + 0.5 * Math.abs(wind) * lifeSec * lifeSec;
      const travelY = Math.abs(vyBase) * lifeSec + 0.5 * Math.abs(gravity) * lifeSec * lifeSec;
      const wrapFullX = rawSpanW >= 0.85 || (isLine && (rawSpanW >= 0.45 || travelX >= spanW * 0.85));
      const wrapFullY = rawSpanH >= 0.85 || (isLine && (rawOy <= 0.25 || travelY >= spanH * 0.85));

      // Wrap region: full viewport when emitter covers most of screen or line streaks travel past their spawn box
      const wrapMinX = wrapFullX ? -40 : ox - spanW * 0.5 - 40;
      const wrapMaxX = wrapFullX ? width + 40 : ox + spanW * 0.5 + 40;
      const wrapMinY = wrapFullY ? -60 : oy - spanH * 0.5 - 60;
      const wrapMaxY = wrapFullY ? height + 60 : oy + spanH * 0.5 + 60;
      const wrapW = Math.max(1, wrapMaxX - wrapMinX);
      const wrapH = Math.max(1, wrapMaxY - wrapMinY);
      const wrapCoord = (val: number, min: number, span: number): number =>
        min + ((((val - min) % span) + span) % span);

      // For top-edge / narrow-band line rain emitters, distribute spawn uniformly across the full wrap viewport
      const spawnOx = isLine && wrapFullX && rawSpanW < 0.85 ? width * 0.5 : ox;
      const spawnOy = isLine && wrapFullY && rawOy <= 0.25 && rawSpanH < 0.85 ? height * 0.5 : oy;
      const spawnSpanW = isLine && wrapFullX && rawSpanW < 0.85 ? Math.max(spanW, width) : spanW;
      const spawnSpanH = isLine && wrapFullY && rawSpanH < 0.85 ? Math.max(spanH, height) : spanH;
      const turbulence = clamp(
        isFiniteNum(emitter.turbulence) ? emitter.turbulence : 0,
        OPTIONAL_ADDON_BOUNDS.particles.turbulence.min,
        OPTIONAL_ADDON_BOUNDS.particles.turbulence.max,
      );
      const trailLength = clamp(
        isFiniteNum(emitter.trailLength) ? emitter.trailLength : isLine ? 28 : 0,
        OPTIONAL_ADDON_BOUNDS.particles.trailLength.min,
        OPTIONAL_ADDON_BOUNDS.particles.trailLength.max,
      );

      const baseSize = clamp(isFiniteNum(emitter.size) ? emitter.size : shape === 'glow' ? 14 : 2.2, 1, 64);
      const rawEmitterAlpha = clamp(isFiniteNum(emitter.opacity) ? emitter.opacity : 0.82, 0.08, 1);
      const baseAlpha = rawEmitterAlpha * opacityMultiplier;
      const primaryColor = (emitter.color || accent || '#E2E8F0').trim();
      const safeStampColor = normalizeCssColorToHex6(primaryColor) ?? '#FFFFFF';

      ctx.save();
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';

      if (shape === 'glow') {
        const stamp = getGlowSpriteStamp(safeStampColor);
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < count; i++) {
          const seed = emitterIndex * 997 + i * 31.7 + 19;
          const st = computeDeterministicParticleState({
            seed,
            globalSec,
            lifeSec,
            ox,
            oy,
            spanW,
            spanH,
            vxBase,
            vyBase,
            wind,
            gravity,
            turbulence,
          });
          const px = wrapCoord(st.px, wrapMinX, wrapW);
          const py = wrapCoord(st.py, wrapMinY, wrapH);
          const env = Math.sin(st.u * Math.PI);
          const atten = headerAlphaAtten ? headerAlphaAtten(py) : 1;
          const alpha = clamp(baseAlpha * env * atten, 0, 0.9);
          if (alpha <= 0.015) continue;

          const r = baseSize * resScale * 0.7 * (0.7 + detHash(seed + 7.7) * 0.65);
          ctx.globalAlpha = alpha;
          if (stamp) {
            ctx.drawImage(stamp, px - r, py - r, r * 2, r * 2);
          } else {
            ctx.fillStyle = primaryColor;
            ctx.beginPath();
            ctx.arc(px, py, r * 0.45, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
        return true;
      }

      // Batched single-path `line` rendering (rain / diagonal streaks / sparks) — zero shadowBlur!
      ctx.globalCompositeOperation = 'source-over';
      if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
      ctx.strokeStyle = primaryColor;
      ctx.lineWidth = clamp(baseSize * 0.9 * resScale, 2.0, 6.0);
      ctx.lineCap = 'round';
      ctx.globalAlpha =
        opacityMultiplier <= 0.01 ? 0 : clamp(rawEmitterAlpha * 0.96, 0.35, 0.96) * opacityMultiplier;
      ctx.beginPath();
      const segLen = Math.max(12, trailLength) * resScale;
      let drawn = 0;
      for (let i = 0; i < count; i++) {
        const seed = emitterIndex * 997 + i * 31.7 + 19;
        const st = computeDeterministicParticleState({
          seed,
          globalSec,
          lifeSec,
          ox: spawnOx,
          oy: spawnOy,
          spanW: spawnSpanW,
          spanH: spawnSpanH,
          vxBase,
          vyBase,
          wind,
          gravity,
          turbulence,
        });
        const px = wrapCoord(st.px, wrapMinX, wrapW);
        const py = wrapCoord(st.py, wrapMinY, wrapH);
        const speed = Math.hypot(st.vx, st.vy) || 1;
        const len = segLen * (0.75 + detHash(seed + 9.1) * 0.55);
        const dx = (st.vx / speed) * len;
        const dy = (st.vy / speed) * len;
        ctx.moveTo(px, py);
        ctx.lineTo(px - dx, py - dy);
        drawn++;
      }
      if (drawn > 0) ctx.stroke();
      ctx.restore();
      return true;
    },
    false,
  );

  return handled === true;
}

// ---------------------------------------------------------------------------
// 2. Explicit Camera Lens Shake (pure matrix tx/ty/rotRad offset)
// ---------------------------------------------------------------------------

export function computeCameraShakeOffset(
  shake: BlueprintAddonCameraShake | undefined | null,
  sceneProgress: number,
  globalSec: number,
): CameraShakeOffset {
  if (!shake || typeof shake !== 'object') {
    return { x: 0, y: 0, rotRad: 0 };
  }
  const res = runAddonSafe<CameraShakeOffset>(
    'cameraLensShake',
    () => {
      const b = OPTIONAL_ADDON_BOUNDS.shake;
      const amp = clamp(isFiniteNum(shake.amp) ? shake.amp : 0, b.amp.min, b.amp.max);
      const freq = clamp(isFiniteNum(shake.freq) ? shake.freq : 12, b.freq.min, b.freq.max);
      const startT = clamp(isFiniteNum(shake.startT) ? shake.startT : 0, b.startT.min, b.startT.max);
      const rawEndT = clamp(isFiniteNum(shake.endT) ? shake.endT : 1, b.endT.min, b.endT.max);
      const endT = Math.max(startT, rawEndT);
      const p = clamp(isFiniteNum(sceneProgress) ? sceneProgress : 0, 0, 1);

      if (amp <= 0.01 || freq <= 0.01 || p < startT || p > endT) {
        return { x: 0, y: 0, rotRad: 0 };
      }

      const span = Math.max(0.001, endT - startT);
      const localU = clamp((p - startT) / span, 0, 1);
      // Smooth attack/decay envelope so shake starts and stops without snapping.
      const env = Math.sin(localU * Math.PI);
      const t = isFiniteNum(globalSec) ? globalSec : 0;
      const omega = freq * Math.PI * 2;

      const nx = Math.sin(t * omega * 0.91 + 0.7) * 0.65 + Math.sin(t * omega * 1.47 + 2.1) * 0.35;
      const ny = Math.cos(t * omega * 0.83 + 1.3) * 0.65 + Math.sin(t * omega * 1.31 + 0.4) * 0.35;
      const nr = Math.sin(t * omega * 0.67 + 2.9);

      return {
        x: clamp(nx * amp * env, -b.amp.max, b.amp.max),
        y: clamp(ny * amp * env, -b.amp.max, b.amp.max),
        rotRad: clamp(nr * amp * env * 0.0008, -0.04, 0.04),
      };
    },
    { x: 0, y: 0, rotRad: 0 },
  );
  return res ?? { x: 0, y: 0, rotRad: 0 };
}

// ---------------------------------------------------------------------------
// 3. Quarter-Resolution Depth-of-Field Band Mask (blur <= 6px)
// ---------------------------------------------------------------------------

let dofScratchCanvas: HTMLCanvasElement | null = null;
let dofMaskCanvas: HTMLCanvasElement | null = null;

export function applyDepthOfFieldBandMask(
  ctx: CanvasRenderingContext2D,
  opts: {
    width: number;
    height: number;
    depthOfField?: BlueprintAddonDof | null;
  },
): boolean {
  const { width, height, depthOfField } = opts;
  if (!depthOfField || typeof depthOfField !== 'object') return false;
  if (depthOfField.focalY === undefined && depthOfField.blurAmount === undefined) return false;

  const applied = runAddonSafe<boolean>(
    'depthOfFieldBandMask',
    () => {
      const b = OPTIONAL_ADDON_BOUNDS.depthOfField;
      const blurAmount = clamp(
        isFiniteNum(depthOfField.blurAmount) ? depthOfField.blurAmount : 0,
        b.blurAmount.min,
        b.blurAmount.max,
      );
      if (blurAmount <= 0.1 || width <= 4 || height <= 4) return false;

      const srcCanvas = ctx.canvas as HTMLCanvasElement | undefined;
      if (!srcCanvas) return false;

      const focalY = clamp(
        isFiniteNum(depthOfField.focalY) ? depthOfField.focalY : 0.55,
        b.focalY.min,
        b.focalY.max,
      );

      // Quarter-resolution (0.25x) offscreen scratch canvas for mobile 60fps safety
      const sw = Math.max(16, Math.round(width * 0.25));
      const sh = Math.max(16, Math.round(height * 0.25));
      if (!dofScratchCanvas) dofScratchCanvas = createScratchCanvas(sw, sh);
      if (!dofScratchCanvas) return false;
      if (dofScratchCanvas.width !== sw || dofScratchCanvas.height !== sh) {
        dofScratchCanvas.width = sw;
        dofScratchCanvas.height = sh;
      }
      const sctx = dofScratchCanvas.getContext('2d');
      if (!sctx) return false;

      sctx.clearRect(0, 0, sw, sh);
      if ('filter' in sctx) {
        // Blur scaled to quarter-res pixels while keeping final visual cap <= 6px
        sctx.filter = `blur(${Math.max(0.5, blurAmount * 0.45).toFixed(2)}px)`;
      }
      sctx.drawImage(srcCanvas, 0, 0, sw, sh);
      if ('filter' in sctx) sctx.filter = 'none';

      // Build soft vertical band mask: transparent around focalY, opaque at top/bottom edges
      if (!dofMaskCanvas) dofMaskCanvas = createScratchCanvas(sw, sh);
      if (!dofMaskCanvas) return false;
      if (dofMaskCanvas.width !== sw || dofMaskCanvas.height !== sh) {
        dofMaskCanvas.width = sw;
        dofMaskCanvas.height = sh;
      }
      const mctx = dofMaskCanvas.getContext('2d');
      if (!mctx) return false;

      mctx.globalCompositeOperation = 'source-over';
      mctx.clearRect(0, 0, sw, sh);
      mctx.drawImage(dofScratchCanvas, 0, 0);
      mctx.globalCompositeOperation = 'destination-in';
      const bandGrad = mctx.createLinearGradient(0, 0, 0, sh);
      const sharpHalf = 0.18;
      const topBlurEnd = clamp(focalY - sharpHalf - 0.18, 0, 1);
      const topSharp = clamp(focalY - sharpHalf, 0, 1);
      const botSharp = clamp(focalY + sharpHalf, 0, 1);
      const botBlurStart = clamp(focalY + sharpHalf + 0.18, 0, 1);
      bandGrad.addColorStop(0, 'rgba(0,0,0,0.92)');
      bandGrad.addColorStop(topBlurEnd, 'rgba(0,0,0,0.45)');
      bandGrad.addColorStop(topSharp, 'rgba(0,0,0,0)');
      bandGrad.addColorStop(botSharp, 'rgba(0,0,0,0)');
      bandGrad.addColorStop(botBlurStart, 'rgba(0,0,0,0.45)');
      bandGrad.addColorStop(1, 'rgba(0,0,0,0.92)');
      mctx.fillStyle = bandGrad;
      mctx.fillRect(0, 0, sw, sh);
      mctx.globalCompositeOperation = 'source-over';

      ctx.save();
      ctx.globalAlpha = clamp(blurAmount / 6, 0.25, 0.9);
      ctx.drawImage(dofMaskCanvas, 0, 0, width, height);
      ctx.restore();
      return true;
    },
    false,
  );
  return applied === true;
}

// ---------------------------------------------------------------------------
// 4. Optional Color Grading (`contrast`, `saturation`, `brightness`, `vignette`, `tintHex`, `tintOpacity`)
// ---------------------------------------------------------------------------

export interface NormalizedColorGrading {
  contrast: number;
  saturation: number;
  brightness: number;
  vignette: number;
  tintHex?: string;
  tintOpacity: number;
  needsFilterPass: boolean;
}

export function normalizeColorGradingParams(
  raw: BlueprintAddonColorGrading | undefined | null,
): NormalizedColorGrading | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = OPTIONAL_ADDON_BOUNDS.colorGrading;
  const contrast = clamp(isFiniteNum(raw.contrast) ? raw.contrast : 1, b.contrast.min, b.contrast.max);
  const saturation = clamp(isFiniteNum(raw.saturation) ? raw.saturation : 1, b.saturation.min, b.saturation.max);
  const brightness = clamp(isFiniteNum(raw.brightness) ? raw.brightness : 1, b.brightness.min, b.brightness.max);
  const vignette = clamp(isFiniteNum(raw.vignette) ? raw.vignette : 0, b.vignette.min, b.vignette.max);
  const tintHex = normalizeCssColorToHex6(raw.tintHex);
  const tintOpacity = tintHex
    ? clamp(isFiniteNum(raw.tintOpacity) ? raw.tintOpacity : 0, b.tintOpacity.min, b.tintOpacity.max)
    : 0;

  const needsFilterPass =
    Math.abs(contrast - 1) > 0.01 ||
    Math.abs(saturation - 1) > 0.01 ||
    Math.abs(brightness - 1) > 0.01;

  if (!needsFilterPass && vignette <= 0.01 && tintOpacity <= 0.01) {
    return null;
  }

  return { contrast, saturation, brightness, vignette, tintHex, tintOpacity, needsFilterPass };
}

let gradeScratchCanvas: HTMLCanvasElement | null = null;

/**
 * Applies optional Phase 3 color grading. Skips completely at identity defaults.
 * `contrast`/`saturation`/`brightness` filter pass runs ONLY when any differs from `1.0`.
 */
export function applyColorGradingAddon(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  raw: BlueprintAddonColorGrading | undefined | null,
): boolean {
  const params = normalizeColorGradingParams(raw);
  if (!params) return false;

  const applied = runAddonSafe<boolean>(
    'colorGradingAddon',
    () => {
      // 1. Optional filter pass ONLY when contrast/saturation/brightness differ from 1.0
      if (params.needsFilterPass && 'filter' in ctx && ctx.canvas) {
        const gw = Math.max(1, Math.round(width));
        const gh = Math.max(1, Math.round(height));
        if (!gradeScratchCanvas) gradeScratchCanvas = createScratchCanvas(gw, gh);
        if (gradeScratchCanvas) {
          if (gradeScratchCanvas.width !== gw || gradeScratchCanvas.height !== gh) {
            gradeScratchCanvas.width = gw;
            gradeScratchCanvas.height = gh;
          }
          const gctx = gradeScratchCanvas.getContext('2d');
          if (gctx) {
            gctx.clearRect(0, 0, gw, gh);
            gctx.drawImage(ctx.canvas, 0, 0, gw, gh);

            ctx.save();
            ctx.filter = `contrast(${params.contrast.toFixed(3)}) saturate(${params.saturation.toFixed(3)}) brightness(${params.brightness.toFixed(3)})`;
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
            ctx.drawImage(gradeScratchCanvas, 0, 0, width, height);
            ctx.filter = 'none';
            ctx.restore();
          }
        }
      }

      // 2. Fast tint wash
      if (params.tintHex && params.tintOpacity > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'soft-light';
        ctx.globalAlpha = params.tintOpacity;
        ctx.fillStyle = params.tintHex;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      // 3. Fast radial vignette
      if (params.vignette > 0.01) {
        const cx = width * 0.5;
        const cy = height * 0.5;
        const outerR = Math.hypot(cx, cy);
        const vigGrad = ctx.createRadialGradient(cx, cy, outerR * 0.35, cx, cy, outerR);
        vigGrad.addColorStop(0, 'rgba(0,0,0,0)');
        vigGrad.addColorStop(1, `rgba(0,0,0,${clamp(params.vignette * 0.85, 0, 0.85).toFixed(3)})`);
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = vigGrad;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
      return true;
    },
    false,
  );
  return applied === true;
}
