/**
 * OmniFlow Universal Cinema-Grade Art-Direction Engine (All 7 Video Categories)
 *
 * Enforces cohesive multi-layer studio aesthetics across:
 *   1. general_shorts   — Kinetic modern geometric/glassmorphic depth & energetic micro-motion
 *   2. educational      — Luminous blueprint diagrams, glowing interconnected nodes & clarity
 *   3. storytelling     — Atmospheric parallax depth, moody embers/mist/rain/starlight & rim-light
 *   4. finance_facts    — Executive dark-gold/emerald contrast, rising light curves & coin trails
 *   5. motivation       — Dramatic high-contrast god-rays, mountain zenith & upward embers
 *   6. vedic_astrology  — Royal cosmic starfields, warm gold/saffron luminescence & sacred dust
 *   7. custom_topic     — Adaptive procedural 3D/Canvas studio lighting matching brand palette
 *
 * Mandatory Universal Visual Quality Rules:
 * - Minimum 3 depth layers (radial gradient atmosphere + parallax ambient particles + focal art)
 * - Studio lighting (radial/linear gradients, soft shadowBlur, additive 'lighter' blooms, audioLevel pulse)
 * - ZERO crude rectangular border boxes around characters, icons, or diagrams
 * - Safe central hero framing strictly within 25%–72% canvas height (zero top/bottom caption overlap)
 */

import { VisualPresetId } from '../data/creatorPresets';
import { withAlpha } from './blueprintCinematicFx';
import { SelfCodedPalette } from './selfCodingCanvasEngine';

export interface CinemaCategoryArtDirection {
  id: VisualPresetId;
  label: string;
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  primary: string;
  secondary: string;
  accent: string;
  glow: string;
  particleKind: 'shards' | 'nodes' | 'mist_embers' | 'gold_trails' | 'god_rays' | 'cosmic_dust' | 'adaptive';
  artDirectionPrompt: string;
}

export const CINEMA_CATEGORY_ART_DIRECTIONS: Record<VisualPresetId, CinemaCategoryArtDirection> = {
  general_shorts: {
    id: 'general_shorts',
    label: 'General Shorts / Reels',
    bgTop: '#081326',
    bgMid: '#0D1B36',
    bgBottom: '#050814',
    primary: '#34D399',
    secondary: '#38BDF8',
    accent: '#A78BFA',
    glow: 'rgba(52, 211, 153, 0.55)',
    particleKind: 'shards',
    artDirectionPrompt:
      'Crisp kinetic geometric & translucent glassmorphic depth planes, vibrant emerald/cyan/violet gradient lighting, energetic micro-motion arcs, specular light sweeps, and punchy audio-reactive rhythmic rings.',
  },
  educational: {
    id: 'educational',
    label: 'Educational / Explainer',
    bgTop: '#07182E',
    bgMid: '#0A223D',
    bgBottom: '#040A16',
    primary: '#38BDF8',
    secondary: '#22D3EE',
    accent: '#FBBF24',
    glow: 'rgba(56, 189, 248, 0.55)',
    particleKind: 'nodes',
    artDirectionPrompt:
      'Clean luminous holographic blueprint diagrams, step-by-step animated glowing nodes connected by flowing energy arrows and Bezier light paths, precision geometric rings, and structured visual clarity with ZERO rectangular border boxes.',
  },
  storytelling: {
    id: 'storytelling',
    label: 'Stories & Narratives',
    bgTop: '#160E2A',
    bgMid: '#23143D',
    bgBottom: '#080512',
    primary: '#F59E0B',
    secondary: '#C084FC',
    accent: '#FB7185',
    glow: 'rgba(245, 158, 11, 0.5)',
    particleKind: 'mist_embers',
    artDirectionPrompt:
      'Atmospheric multi-layer parallax horizon depth, expressive rim-lit silhouettes or symbolic story artifacts (lanterns, pathways, portals, horizons), moody drifting mist, glowing embers, rain/starlight streaks, and cinematic breathing camera motion.',
  },
  finance_facts: {
    id: 'finance_facts',
    label: 'Finance & Facts',
    bgTop: '#071C19',
    bgMid: '#0B2822',
    bgBottom: '#030B0A',
    primary: '#FBBF24',
    secondary: '#10B981',
    accent: '#34D399',
    glow: 'rgba(251, 191, 36, 0.52)',
    particleKind: 'gold_trails',
    artDirectionPrompt:
      'Executive dark-emerald and brushed-gold contrast, sleek 3D/2.5D glowing holographic bars, ascending exponential golden growth curves with pulsing milestone beacons, rising currency/coin light trails, and zero boxed frames.',
  },
  motivation: {
    id: 'motivation',
    label: 'Motivation & Mindset',
    bgTop: '#240E07',
    bgMid: '#36160A',
    bgBottom: '#0B0402',
    primary: '#F97316',
    secondary: '#FBBF24',
    accent: '#FDE68A',
    glow: 'rgba(249, 115, 22, 0.58)',
    particleKind: 'god_rays',
    artDirectionPrompt:
      'Dramatic high-contrast studio lighting, volumetric rising golden sunbeams/god-rays, heroic mountain peak or breakthrough energy silhouettes, ascending hot embers, and bold audio-reactive heartbeat light waves.',
  },
  vedic_astrology: {
    id: 'vedic_astrology',
    label: 'Vedic / Astrology',
    bgTop: '#1B0A24',
    bgMid: '#2C1030',
    bgBottom: '#090412',
    primary: '#F5C451',
    secondary: '#F97316',
    accent: '#FDE68A',
    glow: 'rgba(245, 196, 81, 0.58)',
    particleKind: 'cosmic_dust',
    artDirectionPrompt:
      'Royal cosmic starfield depth, warm gold and saffron luminescence, intricate rotating sacred geometry (Yantras, Lotus petals, Diya flames, Kalash, Mandala rings, celestial orbits), reverent serene 60fps motion, and radiant divine light blooms.',
  },
  custom_topic: {
    id: 'custom_topic',
    label: 'Custom Video Style',
    bgTop: '#0C1226',
    bgMid: '#151C38',
    bgBottom: '#050712',
    primary: '#38BDF8',
    secondary: '#F59E0B',
    accent: '#E879F9',
    glow: 'rgba(56, 189, 248, 0.52)',
    particleKind: 'adaptive',
    artDirectionPrompt:
      'Adaptive procedural 3D/Canvas showcase art tailored faithfully to the user prompt subject and mood, combining multi-layered studio lighting, volumetric depth glows, floating parallax particles, and smooth 60fps harmonic animation.',
  },
};

export function getCinemaCategoryArtDirection(
  visualPreset?: VisualPresetId | null,
): CinemaCategoryArtDirection {
  if (visualPreset && visualPreset in CINEMA_CATEGORY_ART_DIRECTIONS) {
    return CINEMA_CATEGORY_ART_DIRECTIONS[visualPreset];
  }
  return CINEMA_CATEGORY_ART_DIRECTIONS.custom_topic;
}

export function getCategorySelfCodedPalette(
  visualPreset?: VisualPresetId | null,
  overrides?: Partial<SelfCodedPalette>,
): SelfCodedPalette {
  const dir = getCinemaCategoryArtDirection(visualPreset);
  return {
    primary: overrides?.primary || dir.primary,
    secondary: overrides?.secondary || dir.secondary,
    accent: overrides?.accent || dir.accent,
    glow: overrides?.glow || dir.glow,
    bgTop: overrides?.bgTop || dir.bgTop,
    bgBottom: overrides?.bgBottom || dir.bgBottom,
    isDark: overrides?.isDark ?? true,
  };
}

/**
 * Shared category-aware prompt constitution injected into AI Self-Coding & Enhance & Polish calls.
 */
export function buildCategoryArtDirectionPromptBlock(
  visualPreset?: VisualPresetId | null,
): string {
  const dir = getCinemaCategoryArtDirection(visualPreset);
  return `CATEGORY-AWARE CINEMA ART-DIRECTION (${dir.label}):
- Visual Style Signature: ${dir.artDirectionPrompt}

MANDATORY UNIVERSAL VISUAL QUALITY RULES (ZERO AMATEUR SHAPES OR BOXES):
1. MULTI-LAYER 3D/2.5D DEPTH (MINIMUM 3 LAYERS):
   - Layer A (Back Atmosphere): Soft feathered radial halo/nebula bloom (transparent edges — DO NOT fill the entire canvas with an opaque solid rectangle so the studio backdrop shines through seamlessly).
   - Layer B (Parallax Ambient Particles): 24–48 depth-layered drifting particles, embers, starlight, or light trails with parallax speed and subtle additive light blooms (ctx.globalCompositeOperation = 'lighter').
   - Layer C (Central Focal 3D/2.5D Hero): Detailed, multi-part procedural artwork (layered 3D perspective projections, Bezier curves, glowing energy rings, rim-lit silhouettes, or animated holographic diagrams).
2. STUDIO LIGHTING & AUDIO-REACTIVE 60FPS MOTION:
   - Use ctx.createRadialGradient, ctx.createLinearGradient, soft ctx.shadowColor / ctx.shadowBlur glows, and additive light blooms (always reset ctx.globalCompositeOperation = 'source-over' cleanly).
   - Drive smooth continuous 60fps harmonic motion via Math.sin/Math.cos(time * ...) and subtle audioLevel reactivity (scale/glow pulse 1 + audioLevel * 0.12).
3. ZERO RECTANGULAR BORDER BOXES & SAFE ZONE FRAMING:
   - STRICTLY FORBIDDEN: Never enclose characters, icons, charts, or diagrams inside rectangular card borders, frames, or crude strokeRect boxes!
   - Keep the focal hero centered horizontally at cx = width * 0.5 and strictly inside the middle safe zone (25% to 72% canvas height, centered around cy = height * 0.46, max radius <= Math.min(width * 0.38, height * 0.22)) so top brand pills and bottom 1-line captions NEVER overlap.`;
}

/**
 * Renders Layer 1 (radial gradient studio backdrop + category volumetric light signature)
 * and Layer 2 (parallax ambient particles with additive blooms & audio-reactive pulse)
 * cleanly behind ANY foreground hero across all 7 categories.
 */
export function drawCategoryCinemaAtmosphereBackdrop(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timeSec: number;
  visualPreset?: VisualPresetId | null;
  audioLevel?: number;
  customBgTop?: string;
  customBgBottom?: string;
  customAccent?: string;
  transparentOverlayOnly?: boolean;
}): void {
  const {
    ctx,
    width,
    height,
    timeSec,
    visualPreset,
    audioLevel = 0,
    customBgTop,
    customBgBottom,
    customAccent,
    transparentOverlayOnly = false,
  } = params;

  const dir = getCinemaCategoryArtDirection(visualPreset);
  const accent = customAccent || dir.primary;
  const secondary = dir.secondary;
  const pulse = Math.max(0, Math.min(1, audioLevel));
  const minDim = Math.min(width, height);
  const cx = width * 0.5;
  const cy = height * 0.46; // Center of 25%..72% visual safe zone

  ctx.save();

  // LAYER 1: Multi-Stop Radial & Vertical Studio Atmosphere
  if (!transparentOverlayOnly) {
    const baseGrad = ctx.createLinearGradient(0, 0, 0, height);
    baseGrad.addColorStop(0, customBgTop || dir.bgTop);
    baseGrad.addColorStop(0.48, dir.bgMid);
    baseGrad.addColorStop(1, customBgBottom || dir.bgBottom);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, width, height);
  }

  // Focal Studio Key-Light Radial Bloom in the 25%..72% safe zone
  const keyR = minDim * (0.58 + pulse * 0.08);
  const keyGrad = ctx.createRadialGradient(
    cx + Math.sin(timeSec * 0.45) * width * 0.03,
    cy + Math.cos(timeSec * 0.35) * height * 0.02,
    minDim * 0.02,
    cx,
    cy,
    keyR,
  );
  keyGrad.addColorStop(0, withAlpha(accent, 0.188));
  keyGrad.addColorStop(0.45, withAlpha(secondary, 0.086));
  keyGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = keyGrad;
  ctx.fillRect(0, 0, width, height);

  // Category-Specific Volumetric Lighting Signature (Zero Boxes, Edge-Feathered)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  if (dir.particleKind === 'god_rays') {
    // Motivation & Mindset: Dramatic rising golden sunbeams / god-rays
    const rayCount = 7;
    const originY = height * 0.78;
    for (let i = 0; i < rayCount; i++) {
      const spread = ((i / (rayCount - 1)) - 0.5) * 1.15;
      const sway = Math.sin(timeSec * 0.55 + i * 1.1) * 0.06;
      const angle = -Math.PI / 2 + spread + sway;
      const rayLen = height * 0.85;
      const halfW = width * (0.04 + (i % 2) * 0.025);
      const tx = cx + Math.cos(angle) * rayLen;
      const ty = originY + Math.sin(angle) * rayLen;
      const rayGrad = ctx.createLinearGradient(cx, originY, tx, ty);
      rayGrad.addColorStop(0, `rgba(251, 191, 36, ${(0.12 + pulse * 0.08).toFixed(3)})`);
      rayGrad.addColorStop(0.55, 'rgba(249, 115, 22, 0.04)');
      rayGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(cx - halfW * 0.35, originY);
      ctx.lineTo(tx - halfW * 1.6, ty);
      ctx.lineTo(tx + halfW * 1.6, ty);
      ctx.lineTo(cx + halfW * 0.35, originY);
      ctx.closePath();
      ctx.fill();
    }
  } else if (dir.particleKind === 'nodes') {
    // Educational / Explainer: Luminous radial blueprint constellation rings & faint vector grid
    const ringCount = 3;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.10)';
    ctx.lineWidth = 1.1;
    for (let r = 1; r <= ringCount; r++) {
      const rad = minDim * (0.14 * r + 0.04) * (1 + pulse * 0.03);
      ctx.beginPath();
      ctx.setLineDash(r % 2 === 0 ? [6, 10] : []);
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // Floating connected luminous constellation nodes
    const nodePts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2 + timeSec * (i % 2 === 0 ? 0.14 : -0.1);
      const dist = minDim * (0.24 + (i % 3) * 0.11);
      nodePts.push({
        x: cx + Math.cos(ang) * dist,
        y: cy + Math.sin(ang) * dist * 0.72,
      });
    }
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.13)';
    ctx.lineWidth = 1;
    for (let i = 0; i < nodePts.length; i++) {
      const a = nodePts[i];
      const b = nodePts[(i + 1) % nodePts.length];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(125, 211, 252, 0.42)';
      ctx.beginPath();
      ctx.arc(a.x, a.y, 2.2 + pulse * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (dir.particleKind === 'gold_trails') {
    // Finance & Facts: Executive perspective horizon sheen & subtle rising golden curve wave
    const sweepY = height * 0.68;
    ctx.strokeStyle = `rgba(251, 191, 36, ${(0.16 + pulse * 0.12).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const px = width * (0.08 + t * 0.84);
      const py = sweepY - Math.pow(t, 1.75) * height * 0.24 + Math.sin(timeSec * 1.6 + t * 6) * 5;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  } else if (dir.particleKind === 'shards') {
    // General Shorts / Reels: Sleek kinetic glassmorphic light-sweep beams
    for (let i = 0; i < 4; i++) {
      const phase = ((timeSec * 0.22 + i * 0.27) % 1.4) - 0.2;
      const bx = width * phase;
      const beamW = width * 0.16;
      const sweepGrad = ctx.createLinearGradient(bx - beamW, 0, bx + beamW, height);
      sweepGrad.addColorStop(0, 'rgba(52, 211, 153, 0)');
      sweepGrad.addColorStop(0.5, i % 2 === 0 ? 'rgba(56, 189, 248, 0.08)' : 'rgba(167, 139, 250, 0.08)');
      sweepGrad.addColorStop(1, 'rgba(52, 211, 153, 0)');
      ctx.fillStyle = sweepGrad;
      ctx.beginPath();
      ctx.moveTo(bx - beamW * 0.4, 0);
      ctx.lineTo(bx + beamW * 0.6, 0);
      ctx.lineTo(bx - beamW * 0.1, height);
      ctx.lineTo(bx - beamW * 1.1, height);
      ctx.closePath();
      ctx.fill();
    }
  } else if (dir.particleKind === 'mist_embers') {
    // Stories & Narratives: Atmospheric multi-layer parallax mist waves
    for (let layer = 0; layer < 2; layer++) {
      const mistY = height * (0.58 + layer * 0.11);
      const drift = Math.sin(timeSec * (0.35 + layer * 0.15) + layer * 2) * width * 0.08;
      const mistGrad = ctx.createRadialGradient(
        cx + drift,
        mistY,
        minDim * 0.04,
        cx + drift,
        mistY,
        width * 0.55,
      );
      mistGrad.addColorStop(0, layer === 0 ? 'rgba(192, 132, 252, 0.11)' : 'rgba(245, 158, 11, 0.09)');
      mistGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = mistGrad;
      ctx.fillRect(0, mistY - height * 0.25, width, height * 0.5);
    }
  }

  // LAYER 2: Parallax Ambient Particles (Depth-Sorted Near/Far + Audio Pulse)
  const particleCount = 34;
  for (let i = 0; i < particleCount; i++) {
    const depth = (i % 3) + 1; // 1 = far, 2 = mid, 3 = near
    const speedY = (8 + depth * 9) * (dir.particleKind === 'god_rays' || dir.particleKind === 'gold_trails' ? 1.35 : 0.85);
    const seedX = ((i * 97.31) % 100) / 100;
    const seedY = ((i * 53.17) % 100) / 100;
    const px =
      ((seedX * width + Math.sin(timeSec * (0.5 + depth * 0.2) + i) * (10 * depth)) % width + width) %
      width;
    const py =
      ((seedY * height - timeSec * speedY) % height + height) % height;
    const baseR = (0.7 + depth * 0.65) * (1 + pulse * 0.28);
    const twinkle = 0.22 + 0.45 * (0.5 + 0.5 * Math.sin(timeSec * (1.8 + depth * 0.6) + i * 1.9));

    const pColor =
      i % 3 === 0
        ? accent
        : i % 3 === 1
          ? secondary
          : '#FEF3C7';

    ctx.globalAlpha = Math.min(0.85, twinkle * (0.45 + depth * 0.18));
    ctx.fillStyle = pColor;
    ctx.beginPath();
    ctx.arc(px, py, baseR, 0, Math.PI * 2);
    ctx.fill();

    // Soft additive glow halo on foreground parallax particles
    if (depth === 3 && i % 2 === 0) {
      ctx.globalAlpha = twinkle * 0.22;
      ctx.beginPath();
      ctx.arc(px, py, baseR * 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
  ctx.restore();
}
