/**
 * Universal Multi-Genre 2D Articulated Character Rig Engine & 1-Click 2D Scene Templates
 *
 * Clean, dignified editorial 2D vector characters (inspired by Vox / Kurzgesagt flat-vector rigs):
 *   - 5 Modular 60fps Articulated Rigs: Educator, Business Founder, Seeker/Traveler, Student, Sage
 *   - 4 Expressive Gestures: pointing, explaining, walking, meditating
 *   - Customizable outfit, accent, skin & rim-light colors
 *   - Live Audio-Amplitude Mouth/Pulse Sync + Natural Eye-Blink via animationDriverRegistry.ts
 *   - 5 One-Click 2D Scene Templates covering Explainer, Storytelling, Documentary, Vedic & Motivation
 */

import { VisualPresetId } from '../data/creatorPresets';
import { DriverFrameOutput } from './animationDriverRegistry';
import { withAlpha } from './blueprintCinematicFx';
import {
  CustomParticleStyle,
  NormalizedStoryboardDoc,
  SceneLayoutMode,
  StoryboardSceneItem,
} from './mp4DirectorService';
import { BgmMode } from './proceduralAudioEngine';

export type CharacterRig2dId = 'educator' | 'founder' | 'seeker' | 'student' | 'sage';
export type CharacterGesture2d = 'pointing' | 'explaining' | 'walking' | 'meditating';

export type Scene2dTemplateId =
  | 'explainer_infographic'
  | 'character_storytelling'
  | 'editorial_documentary'
  | 'devotional_vedic'
  | 'motivational_journey'
  | 'anime_dramatic_2d';

export interface CharacterRig2dConfig {
  rigId: CharacterRig2dId;
  gesture: CharacterGesture2d;
  outfitColor?: string;
  accentColor?: string;
  skinTone?: string;
  rimColor?: string;
}

export interface CharacterRig2dMeta {
  id: CharacterRig2dId;
  label: string;
  hindiLabel: string;
  defaultGesture: CharacterGesture2d;
  defaultOutfit: string;
  defaultAccent: string;
  defaultSkin: string;
  description: string;
}

export const CHARACTER_RIG_2D_CATALOG: CharacterRig2dMeta[] = [
  {
    id: 'educator',
    label: 'Educator / Narrator',
    hindiLabel: 'शिक्षक / एक्सप्लेनर',
    defaultGesture: 'explaining',
    defaultOutfit: '#1e3a5f',
    defaultAccent: '#38bdf8',
    defaultSkin: '#F6CBA8',
    description: 'Clean blazer & pointer stance for explainers, facts, and science lessons.',
  },
  {
    id: 'founder',
    label: 'Business Founder',
    hindiLabel: 'बिज़नेस फाउंडर',
    defaultGesture: 'pointing',
    defaultOutfit: '#182433',
    defaultAccent: '#10b981',
    defaultSkin: '#F4C5A2',
    description: 'Sharp executive jacket with growth-chart pointing gesture for finance & startups.',
  },
  {
    id: 'seeker',
    label: 'Seeker / Traveler',
    hindiLabel: 'यात्री / साधक',
    defaultGesture: 'walking',
    defaultOutfit: '#5c2018',
    defaultAccent: '#f59e0b',
    defaultSkin: '#F5C7A5',
    description: 'Flowing traveler shawl/coat with smooth walk cycle for stories & journeys.',
  },
  {
    id: 'student',
    label: 'Student / Learner',
    hindiLabel: 'विद्यार्थी / कहानी पात्र',
    defaultGesture: 'explaining',
    defaultOutfit: '#3b2b6b',
    defaultAccent: '#a78bfa',
    defaultSkin: '#F7CEAC',
    description: 'Friendly hoodie & notebook style ideal for moral stories, kids & study tips.',
  },
  {
    id: 'sage',
    label: 'Sage / Acharya',
    hindiLabel: 'आचार्य / गुरु',
    defaultGesture: 'meditating',
    defaultOutfit: '#9a3412',
    defaultAccent: '#fbbf24',
    defaultSkin: '#F5C7A5',
    description: 'Traditional saffron angavastra & sacred tilak for Vedic, spiritual & wisdom shorts.',
  },
];

export interface Scene2dTemplateMeta {
  id: Scene2dTemplateId;
  name: string;
  hindiTag: string;
  badge: string;
  description: string;
  visualPreset: VisualPresetId;
  preferredMotionTheme: 'stick-story' | 'inside-out' | 'paper-atlas' | 'anime-dramatic';
  recommendedBgmMode: BgmMode;
  defaultRig: CharacterRig2dId;
  defaultGesture: CharacterGesture2d;
  defaultLayoutMode: SceneLayoutMode;
  bgTop: string;
  bgBottom: string;
  accent: string;
  glowColor: string;
  particles: CustomParticleStyle;
  zoomIntensity: number;
  motionSpeed: number;
  outfitColor: string;
}

export const SCENE_2D_TEMPLATES: Scene2dTemplateMeta[] = [
  {
    id: 'explainer_infographic',
    name: 'Explainer / Infographic',
    hindiTag: 'शिक्षा व एक्सप्लेनर',
    badge: 'Education',
    description: 'Educator 2D rig + crisp diagram cards, smooth camera pans & clean blueprint glow.',
    visualPreset: 'educational',
    preferredMotionTheme: 'inside-out',
    recommendedBgmMode: 'tech_cyber',
    defaultRig: 'educator',
    defaultGesture: 'pointing',
    defaultLayoutMode: 'standard_emblem',
    bgTop: '#0d2137',
    bgBottom: '#060c18',
    accent: '#38bdf8',
    glowColor: '#60a5fa',
    particles: 'dust',
    zoomIntensity: 1.08,
    motionSpeed: 1.0,
    outfitColor: '#1e3a5f',
  },
  {
    id: 'character_storytelling',
    name: '2D Character Storytelling',
    hindiTag: '2D कहानी / स्टोरी',
    badge: 'Story',
    description: 'Expressive Seeker & Student rigs with warm parallax horizons for moral & life stories.',
    visualPreset: 'storytelling',
    preferredMotionTheme: 'stick-story',
    recommendedBgmMode: 'cinematic_rise',
    defaultRig: 'student',
    defaultGesture: 'walking',
    defaultLayoutMode: 'standard_emblem',
    bgTop: '#24143a',
    bgBottom: '#0d0718',
    accent: '#c084fc',
    glowColor: '#f59e0b',
    particles: 'stars',
    zoomIntensity: 1.12,
    motionSpeed: 1.05,
    outfitColor: '#3b2b6b',
  },
  {
    id: 'editorial_documentary',
    name: 'Editorial Documentary',
    hindiTag: 'डॉक्यूमेंट्री / बिज़नेस',
    badge: 'Business',
    description: 'High-contrast documentary stage with Founder rig, data cards & composed cinematic zoom.',
    visualPreset: 'finance_facts',
    preferredMotionTheme: 'inside-out',
    recommendedBgmMode: 'corporate_news',
    defaultRig: 'founder',
    defaultGesture: 'explaining',
    defaultLayoutMode: 'split_compare',
    bgTop: '#0b2620',
    bgBottom: '#040d0c',
    accent: '#10b981',
    glowColor: '#34d399',
    particles: 'minimal',
    zoomIntensity: 1.05,
    motionSpeed: 0.95,
    outfitColor: '#182433',
  },
  {
    id: 'devotional_vedic',
    name: 'Devotional / Vedic',
    hindiTag: 'वैदिक / ज्योतिष',
    badge: 'Spiritual',
    description: 'Sage & Seeker rigs, Royal Maroon & Gold manuscript, Anti-Clockwise Kundali & Tanpura BGM.',
    visualPreset: 'vedic_astrology',
    preferredMotionTheme: 'paper-atlas',
    recommendedBgmMode: 'vedic_tanpura',
    defaultRig: 'sage',
    defaultGesture: 'meditating',
    defaultLayoutMode: 'standard_emblem',
    bgTop: '#431024',
    bgBottom: '#16091c',
    accent: '#f5c451',
    glowColor: '#fbbf24',
    particles: 'sparks',
    zoomIntensity: 1.04,
    motionSpeed: 0.9,
    outfitColor: '#9a3412',
  },
  {
    id: 'motivational_journey',
    name: 'Motivational Quote & Journey',
    hindiTag: 'मोटिवेशनल सफर',
    badge: 'Motivation',
    description: 'Walking breakthrough Seeker/Founder silhouette + rising golden sparks & punchy energy.',
    visualPreset: 'motivation',
    preferredMotionTheme: 'paper-atlas',
    recommendedBgmMode: 'cinematic_rise',
    defaultRig: 'seeker',
    defaultGesture: 'walking',
    defaultLayoutMode: 'standard_emblem',
    bgTop: '#3f1508',
    bgBottom: '#120603',
    accent: '#f97316',
    glowColor: '#fbbf24',
    particles: 'sparks',
    zoomIntensity: 1.22,
    motionSpeed: 1.2,
    outfitColor: '#5c2018',
  },
  {
    id: 'anime_dramatic_2d',
    name: 'Anime / Dramatic 2D',
    hindiTag: 'ड्रामैटिक 2D (कैनवास FX)',
    badge: 'Dramatic 2D',
    description:
      'High-contrast 2D canvas rig + storm-night rim-light, radial speed-lines & punchy camera zoom (2D stylized FX).',
    visualPreset: 'storytelling',
    preferredMotionTheme: 'anime-dramatic',
    recommendedBgmMode: 'cinematic_rise',
    defaultRig: 'seeker',
    defaultGesture: 'pointing',
    defaultLayoutMode: 'standard_emblem',
    bgTop: '#090D1F',
    bgBottom: '#1C0B2B',
    accent: '#F43F5E',
    glowColor: '#38BDF8',
    particles: 'sparks',
    zoomIntensity: 1.3,
    motionSpeed: 1.24,
    outfitColor: '#1e1b4b',
  },
];

export function getCharacterRigMeta(rigId?: CharacterRig2dId): CharacterRig2dMeta {
  return (
    CHARACTER_RIG_2D_CATALOG.find((r) => r.id === rigId) || CHARACTER_RIG_2D_CATALOG[0]
  );
}

export function getScene2dTemplateById(id?: Scene2dTemplateId): Scene2dTemplateMeta | undefined {
  if (!id) return undefined;
  return SCENE_2D_TEMPLATES.find((t) => t.id === id);
}

/**
 * Automatically selects the best 2D Character Rig & gesture for any shot based on
 * explicit shot customAnim config, active template, visualPreset, and shot text.
 */
export function resolveCharacterRigForShot(
  scene: StoryboardSceneItem,
  visualPreset?: VisualPresetId,
): CharacterRig2dConfig {
  const custom = scene.customAnim;
  const text = `${scene.kicker || ''} ${scene.caption || ''} ${scene.narration || ''}`.toLowerCase();

  let rigId: CharacterRig2dId = custom?.characterRig || 'educator';
  let gesture: CharacterGesture2d = custom?.characterGesture || 'explaining';

  if (!custom?.characterRig) {
    if (
      visualPreset === 'vedic_astrology' ||
      /(गुरु|आचार्य|ऋषि|पंडित|मंत्र|ध्यान|योग|ज्योतिष|sage|guru|vedic|meditat|temple)/.test(text)
    ) {
      rigId = /(यात्रा|रास्ता|संघर्ष|आगे|walk|path|journey)/.test(text) ? 'seeker' : 'sage';
    } else if (
      visualPreset === 'finance_facts' ||
      /(बिज़नेस|व्यापार|पैसा|निवेश|कंपनी|स्टार्टअप|business|finance|startup|money|profit|founder|market)/.test(
        text,
      )
    ) {
      rigId = 'founder';
    } else if (
      visualPreset === 'storytelling' ||
      /(कहानी|लड़का|लड़की|छात्र|स्कूल|बच्चा|दोस्त|story|moral|student|school|kid|boy|girl|village)/.test(
        text,
      )
    ) {
      rigId = /(सफर|जंगल|रास्ता|मंजिल|walk|travel|journey)/.test(text) ? 'seeker' : 'student';
    } else if (
      visualPreset === 'motivation' ||
      /(सफलता|मेहनत|लक्ष्य|जीत|उठो|बदलाव|success|hustle|goal|dream|focus|mindset|win)/.test(text)
    ) {
      rigId = 'seeker';
    } else {
      rigId = 'educator';
    }
  }

  if (!custom?.characterGesture) {
    if (/(ध्यान|शांत|मंत्र|प्रार्थना|meditat|calm|peace|blessing|उपाय)/.test(text)) {
      gesture = 'meditating';
    } else if (/(रास्ता|सफर|चल|यात्रा|बढ़|संघर्ष|walk|journey|path|forward|rise)/.test(text)) {
      gesture = 'walking';
    } else if (/(देखो|नंबर|पॉइंट|स्टेप|चार्ट|डेटा|1\.|2\.|3\.|step|point|rule|chart|tip)/.test(text)) {
      gesture = 'pointing';
    } else {
      gesture = getCharacterRigMeta(rigId).defaultGesture;
    }
  }

  const meta = getCharacterRigMeta(rigId);
  return {
    rigId,
    gesture,
    outfitColor: custom?.characterOutfitColor || meta.defaultOutfit,
    accentColor: custom?.accent || meta.defaultAccent,
    skinTone: meta.defaultSkin,
    rimColor: custom?.glowColor || custom?.accent || meta.defaultAccent,
  };
}

/**
 * Applies a 1-Click 2D Scene Template across an entire storyboard without wiping
 * user-uploaded photos, video clips, or custom SVGs.
 */
export function applyScene2dTemplateToStoryboard(
  storyboard: NormalizedStoryboardDoc,
  templateId: Scene2dTemplateId,
): NormalizedStoryboardDoc {
  const tpl = getScene2dTemplateById(templateId);
  if (!tpl) return storyboard;

  const gestureCycle: CharacterGesture2d[] =
    templateId === 'devotional_vedic'
      ? ['meditating', 'explaining', 'walking', 'meditating']
      : templateId === 'character_storytelling'
        ? ['walking', 'explaining', 'pointing', 'walking']
        : templateId === 'motivational_journey'
          ? ['walking', 'pointing', 'explaining', 'walking']
          : templateId === 'anime_dramatic_2d'
            ? ['pointing', 'walking', 'explaining', 'pointing']
            : ['pointing', 'explaining', 'pointing', 'explaining'];

  const nextScenes = storyboard.scenes.map((sc, idx) => {
    const prevCustom = { ...(sc.customAnim || {}) };
    delete prevCustom.customShotCode;
    const nextVisualModeOverride =
      sc.visualModeOverride === 'digital_human_3d' ? undefined : sc.visualModeOverride;

    return {
      ...sc,
      ...(nextVisualModeOverride ? { visualModeOverride: nextVisualModeOverride } : { visualModeOverride: undefined }),
      layoutMode: sc.layoutMode || tpl.defaultLayoutMode,
      customAnim: {
        ...prevCustom,
        bgTop: tpl.bgTop,
        bgBottom: tpl.bgBottom,
        accent: tpl.accent,
        glowColor: tpl.glowColor,
        particles: tpl.particles,
        zoomIntensity: tpl.zoomIntensity,
        motionSpeed: tpl.motionSpeed,
        characterRig: tpl.defaultRig,
        characterGesture: gestureCycle[idx % gestureCycle.length],
        characterOutfitColor: tpl.outfitColor,
        sceneTemplateId: tpl.id,
        summaryLabel: `${tpl.name} 2D`,
      },
    };
  });

  return {
    ...storyboard,
    preset: tpl.visualPreset,
    scenes: nextScenes,
  };
}

function drawRoundedRectPath(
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
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Renders a complete 60fps 2D Articulated Character Stage (background diorama + floating prop +
 * articulated character with Audio-Amplitude Mouth/Pulse Sync & natural Eye-Blink).
 */
export function drawArticulatedCharacter2DStage(
  ctx: CanvasRenderingContext2D,
  params: {
    x: number;
    y: number;
    cardW: number;
    cardH: number;
    config: CharacterRig2dConfig;
    driverState: DriverFrameOutput;
    globalSec: number;
    localSec: number;
    kickerText?: string;
    captionText?: string;
    isDark?: boolean;
    visualPreset?: VisualPresetId;
  },
): void {
  const {
    x,
    y,
    cardW,
    cardH,
    config,
    driverState,
    globalSec,
    localSec,
    isDark = true,
    visualPreset,
  } = params;

  const accent = config.accentColor || '#38bdf8';
  const outfit = config.outfitColor || '#1e3a5f';
  const skin = config.skinTone || '#F5C7A5';
  const rim = config.rimColor || accent;
  const pulse = driverState.energyPulse;
  const mouth = driverState.mouthOpenness;
  const blink = driverState.blinkAmount;
  const headTilt = driverState.headTiltRad;
  const gestureBoost = driverState.gestureBoost;

  ctx.save();

  // 1. Seamless Full-Frame Edge-Less Stage (NO rounded rectangle clip, NO opaque box backdrop, NO border stroke!)
  // Soft Audio-Reactive Atmospheric Halo blending organically over the active starfield
  const charCenterX = config.gesture === 'pointing' ? x + cardW * 0.34 : x + cardW * 0.5;
  const horizonY = y + cardH * 0.76;
  const haloR = Math.min(cardW, cardH) * (0.46 + pulse * 0.08);
  const haloGrad = ctx.createRadialGradient(
    charCenterX,
    y + cardH * 0.44,
    8,
    charCenterX,
    y + cardH * 0.44,
    haloR,
  );
  haloGrad.addColorStop(0, withAlpha(accent, 0.259));
  haloGrad.addColorStop(0.52, withAlpha(accent, 0.086));
  haloGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(charCenterX, y + cardH * 0.44, haloR, 0, Math.PI * 2);
  ctx.fill();

  // 3. Borderless Cinema-Grade Contextual Stage Projections (ZERO rectangular card boxes!)
  ctx.save();
  if (config.rigId === 'educator' || config.rigId === 'founder') {
    const bx = x + cardW * 0.54;
    const by = y + cardH * 0.16;
    const bw = cardW * 0.38;
    const bh = cardH * 0.5;
    const projCx = bx + bw * 0.5;
    const projCy = by + bh * 0.5;

    // Soft feathered holographic light aura (NO opaque rectangle, NO border frame)
    const auraGrad = ctx.createRadialGradient(projCx, projCy, 8, projCx, projCy, Math.max(bw, bh) * 0.65);
    auraGrad.addColorStop(0, withAlpha(accent, 0.188));
    auraGrad.addColorStop(0.55, withAlpha(accent, 0.063));
    auraGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(projCx, projCy, Math.max(bw, bh) * 0.65, 0, Math.PI * 2);
    ctx.fill();

    // Subtle feathered baseline beam
    const baseLineY = by + bh * 0.84;
    const baseGrad = ctx.createLinearGradient(bx, baseLineY, bx + bw, baseLineY);
    baseGrad.addColorStop(0, 'transparent');
    baseGrad.addColorStop(0.2, withAlpha(accent, 0.4));
    baseGrad.addColorStop(0.8, withAlpha(accent, 0.4));
    baseGrad.addColorStop(1, 'transparent');
    ctx.strokeStyle = baseGrad;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(bx, baseLineY);
    ctx.lineTo(bx + bw, baseLineY);
    ctx.stroke();

    if (visualPreset === 'educational' || (config.rigId === 'educator' && visualPreset !== 'finance_facts')) {
      // Educational / Explainer: Luminous interconnected glowing step-nodes & animated flow arrows
      const nodes = [
        { nx: bx + bw * 0.18, ny: by + bh * 0.72 },
        { nx: bx + bw * 0.44, ny: by + bh * 0.46 },
        { nx: bx + bw * 0.78, ny: by + bh * 0.24 },
        { nx: bx + bw * 0.74, ny: by + bh * 0.68 },
      ];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = withAlpha(accent, 0xaa / 255);
      ctx.lineWidth = 2.2;
      ctx.shadowColor = accent;
      ctx.shadowBlur = 12;
      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        const midX = (a.nx + b.nx) * 0.5;
        const midY = (a.ny + b.ny) * 0.5 - 12;
        ctx.beginPath();
        ctx.moveTo(a.nx, a.ny);
        ctx.quadraticCurveTo(midX, midY, b.nx, b.ny);
        ctx.stroke();
        // Traveling data impulse orb along the Bezier path
        const tOrb = (globalSec * 0.75 + i * 0.33) % 1;
        const inv = 1 - tOrb;
        const ox = inv * inv * a.nx + 2 * inv * tOrb * midX + tOrb * tOrb * b.nx;
        const oy = inv * inv * a.ny + 2 * inv * tOrb * midY + tOrb * tOrb * b.ny;
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(ox, oy, 3.2 + pulse * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      nodes.forEach((n, idx) => {
        const rNode = 8.5 + Math.sin(globalSec * 2.6 + idx) * 1.4 + pulse * 2.5;
        const nGrad = ctx.createRadialGradient(n.nx, n.ny, 1, n.nx, n.ny, rNode * 1.8);
        nGrad.addColorStop(0, '#ffffff');
        nGrad.addColorStop(0.45, accent);
        nGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = nGrad;
        ctx.beginPath();
        ctx.arc(n.nx, n.ny, rNode * 1.8, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    } else {
      // Finance & Business: Sleek 3D-lit floating bars + ascending golden growth curve + coin light blooms
      const barCount = 4;
      const padX = bw * 0.1;
      const barW = (bw - padX * 2) / (barCount * 1.55);
      const curvePts: Array<{ px: number; py: number }> = [];
      for (let i = 0; i < barCount; i++) {
        const targetH = bh * (0.24 + i * 0.16);
        const anim = Math.min(1, localSec * 1.25 - i * 0.12);
        const h = Math.max(10, targetH * Math.max(0.18, anim) * (1 + pulse * 0.09));
        const rx = bx + padX + i * barW * 1.55;
        const ry = baseLineY - h;
        const barGrad = ctx.createLinearGradient(rx, ry, rx, baseLineY);
        barGrad.addColorStop(0, i === barCount - 1 ? '#fde68a' : accent);
        barGrad.addColorStop(1, withAlpha(accent, 0.094));
        ctx.fillStyle = barGrad;
        ctx.shadowColor = i === barCount - 1 ? '#fbbf24' : accent;
        ctx.shadowBlur = 12;
        drawRoundedRectPath(ctx, rx, ry, barW, h, 5);
        ctx.fill();
        curvePts.push({ px: rx + barW * 0.5, py: ry - 10 });
      }
      ctx.shadowBlur = 0;

      // Ascending golden Bezier growth curve with additive beacon glow
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.8;
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      curvePts.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.px, pt.py);
        else {
          const prev = curvePts[idx - 1];
          ctx.quadraticCurveTo((prev.px + pt.px) * 0.5, prev.py - 8, pt.px, pt.py);
        }
      });
      ctx.stroke();
      const tip = curvePts[curvePts.length - 1];
      if (tip) {
        ctx.fillStyle = '#fef3c7';
        ctx.beginPath();
        ctx.arc(tip.px, tip.py, 5 + pulse * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  } else if (config.rigId === 'sage') {
    // Rotating sacred golden halo mandala rings with soft studio luminescence
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(charCenterX, y + cardH * 0.4);
    ctx.rotate(globalSec * 0.18);
    ctx.strokeStyle = withAlpha(accent, 0x66 / 255);
    ctx.shadowColor = accent;
    ctx.shadowBlur = 12;
    ctx.lineWidth = 1.6;
    const r1 = Math.min(cardW, cardH) * 0.28;
    ctx.beginPath();
    ctx.arc(0, 0, r1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, r1 * 1.18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let p = 0; p < 12; p++) {
      const ang = (p / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * r1 * 0.88, Math.sin(ang) * r1 * 0.88);
      ctx.lineTo(Math.cos(ang) * r1 * 1.08, Math.sin(ang) * r1 * 1.08);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    // Atmospheric 2-layer parallax mountain/story horizon with rim-light & volumetric glow
    const parallax = (globalSec * (config.gesture === 'walking' ? 38 : 12)) % cardW;
    for (let layer = 0; layer < 2; layer++) {
      const hillGrad = ctx.createLinearGradient(x, horizonY - cardH * 0.24, x, horizonY);
      hillGrad.addColorStop(0, layer === 0 ? withAlpha(accent, 0.173) : withAlpha(rim, 0.11));
      hillGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = hillGrad;
      ctx.beginPath();
      ctx.moveTo(x, horizonY);
      const peakScale = layer === 0 ? 0.22 : 0.14;
      const speedMul = layer === 0 ? 0.25 : 0.45;
      for (let i = -1; i <= 4; i++) {
        const hx = x + i * (cardW * 0.45) - parallax * speedMul;
        ctx.quadraticCurveTo(hx + cardW * 0.22, horizonY - cardH * peakScale, hx + cardW * 0.45, horizonY);
      }
      ctx.lineTo(x + cardW, horizonY);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();

  // 4. Soft Edge-Less Ground Glow & Feathered Horizon Line (zero hard rectangular ground box)
  const floorGlowR = cardW * 0.34;
  const floorGlow = ctx.createRadialGradient(
    charCenterX,
    horizonY + 8,
    4,
    charCenterX,
    horizonY + 8,
    floorGlowR,
  );
  floorGlow.addColorStop(0, withAlpha(accent, 0.149));
  floorGlow.addColorStop(0.55, isDark ? 'rgba(15,23,42,0.18)' : 'rgba(255,251,235,0.14)');
  floorGlow.addColorStop(1, 'transparent');
  ctx.fillStyle = floorGlow;
  ctx.save();
  ctx.translate(charCenterX, horizonY + 8);
  ctx.scale(1, 0.28);
  ctx.beginPath();
  ctx.arc(0, 0, floorGlowR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (config.gesture !== 'meditating') {
    const horizonGrad = ctx.createLinearGradient(x, horizonY, x + cardW, horizonY);
    horizonGrad.addColorStop(0, 'transparent');
    horizonGrad.addColorStop(0.2, withAlpha(accent, 0.282));
    horizonGrad.addColorStop(0.8, withAlpha(accent, 0.282));
    horizonGrad.addColorStop(1, 'transparent');
    ctx.strokeStyle = horizonGrad;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, horizonY);
    ctx.lineTo(x + cardW, horizonY);
    ctx.stroke();
  }

  // 5. Articulated 2D Character Rig (60fps Limb, Stride, Gesture, Head, Eye-Blink & Audio-Synced Mouth)
  const scale = (cardH / 320) * 1.05;
  const isWalking = config.gesture === 'walking';
  const isMeditating = config.gesture === 'meditating';
  const stride = globalSec * (isWalking ? 4.4 : 1.8);
  const easePendulum = (phase: number): number => {
    const s = Math.sin(phase);
    return Math.sign(s) * (0.5 - 0.5 * Math.cos(Math.PI * Math.abs(s)));
  };
  const breathWave = Math.sin(globalSec * 2.25);
  const breathScaleX = 1 + breathWave * 0.018;
  const breathScaleY = 1 - breathWave * 0.012;
  const breathLiftY = -breathWave * 1.35;
  const bobY = isMeditating
    ? Math.sin(globalSec * 2.1) * 5.5
    : isWalking
      ? -Math.abs(Math.sin(stride)) * 5.5
      : Math.sin(globalSec * 2.4) * 2.2;

  const footY = horizonY + (y + cardH - horizonY) * 0.38;

  // Ground contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
  ctx.beginPath();
  ctx.ellipse(charCenterX, footY + 4, 38 * scale, 7 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(charCenterX, footY - 102 * scale + bobY);
  ctx.scale(scale, scale);

  const legSwingA = isWalking ? easePendulum(stride) * 26 : 0;
  const legSwingB = isWalking ? easePendulum(stride + Math.PI) * 26 : 0;
  const legLiftA = isWalking ? Math.max(0, Math.cos(stride)) * 10 : 0;
  const legLiftB = isWalking ? Math.max(0, Math.cos(stride + Math.PI)) * 10 : 0;

  // 5A. Legs (Seated Lotus Padmasana for Meditating OR Articulated Legs for Standing/Walking)
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (isMeditating) {
    ctx.fillStyle = outfit;
    ctx.strokeStyle = withAlpha(rim, 0xaa / 255);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-22, 68, 30, 14, -0.22, 0, Math.PI * 2);
    ctx.ellipse(22, 68, 30, 14, 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    const drawLeg2d = (hipX: number, swing: number, lift: number, darkShade: boolean) => {
      ctx.strokeStyle = darkShade ? '#0f172a' : '#1e293b';
      ctx.lineWidth = 15;
      ctx.beginPath();
      ctx.moveTo(hipX, 24);
      ctx.quadraticCurveTo(hipX + swing * 0.55, 62 - lift * 0.4, hipX + swing, 96 - lift);
      ctx.stroke();
      // Shoe
      ctx.fillStyle = darkShade ? '#0b0f19' : '#334155';
      ctx.beginPath();
      ctx.ellipse(hipX + swing + 7, 98 - lift, 12, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    drawLeg2d(-10, legSwingB, legLiftB, true);
    drawLeg2d(10, legSwingA, legLiftA, false);
  }

  // Upper body breathing group (subtle chest expand/lift synced with breathing wave)
  ctx.save();
  ctx.translate(0, breathLiftY);
  ctx.scale(breathScaleX, breathScaleY);

  // 5B. Flowing Cape / Uttariya / Backpack behind Torso
  if (config.rigId === 'seeker' || config.rigId === 'sage') {
    const sway =
      Math.sin(globalSec * 2.9) * 7.5 +
      Math.sin(globalSec * 5.3 + 0.7) * 2.6 +
      (isWalking ? easePendulum(stride - 0.6) * 9 : 0);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(-16, -34);
    ctx.bezierCurveTo(-40, -18, -50 + sway * 0.72, 18, -42 + sway, 46);
    ctx.quadraticCurveTo(-24 + sway * 0.55, 48 + Math.cos(globalSec * 3.4) * 1.6, -14, 24);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  } else if (config.rigId === 'student') {
    // Stylish minimal backpack silhouette behind shoulder
    drawRoundedRectPath(ctx, -34, -30, 20, 44, 8);
    ctx.fillStyle = withAlpha(accent, 0xcc / 255);
    ctx.fill();
  }

  // 5C. Torso / Outfit
  ctx.fillStyle = outfit;
  ctx.strokeStyle = withAlpha(rim, 0xaa / 255);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-22, -36);
  ctx.quadraticCurveTo(0, -44, 22, -36);
  ctx.bezierCurveTo(26, -6, 24, 24, 20, isMeditating ? 58 : 34);
  ctx.quadraticCurveTo(0, isMeditating ? 64 : 40, -20, isMeditating ? 58 : 34);
  ctx.bezierCurveTo(-24, 24, -26, -6, -22, -36);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Outfit Collar / Tie / Angavastra Detail
  if (config.rigId === 'educator' || config.rigId === 'founder') {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(-9, -38);
    ctx.lineTo(0, -14);
    ctx.lineTo(9, -38);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(-3, -30);
    ctx.lineTo(3, -30);
    ctx.lineTo(4, -6);
    ctx.lineTo(0, 0);
    ctx.lineTo(-4, -6);
    ctx.closePath();
    ctx.fill();
  } else if (config.rigId === 'sage' || config.rigId === 'seeker') {
    // Diagonal sacred saffron/gold sash
    ctx.strokeStyle = accent;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-18, -34);
    ctx.quadraticCurveTo(0, -4, 19, 26);
    ctx.stroke();
  }

  // 5D. Articulated Arms & Expressive Gestures (with ease-in-out swing)
  const armWave = easePendulum(globalSec * 4.2) * (6 + gestureBoost * 10);
  const drawArm2d = (
    sx: number,
    sy: number,
    ex: number,
    ey: number,
    hx: number,
    hy: number,
    color: string,
  ) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(ex, ey, hx, hy);
    ctx.stroke();
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(hx, hy, 7, 0, Math.PI * 2);
    ctx.fill();
  };

  if (config.gesture === 'pointing') {
    // Left arm relaxed, right arm pointing decisively toward the infographic/chart
    drawArm2d(-20, -28, -32, 0, -26, 22, outfit);
    drawArm2d(20, -28, 44, -18 - armWave * 0.3, 72, -32 - armWave * 0.5, outfit);
    // Luminous pointer tip / energy spark
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(78, -34 - armWave * 0.5, 4 + pulse * 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (config.gesture === 'explaining') {
    drawArm2d(-20, -28, -42, -6 - armWave * 0.4, -36, -16 - armWave * 0.6, outfit);
    drawArm2d(20, -28, 44, -8 + armWave * 0.4, 42, -18 - armWave * 0.6, outfit);
  } else if (config.gesture === 'meditating') {
    drawArm2d(-20, -24, -36, 16, -24, 52, outfit);
    drawArm2d(20, -24, 36, 16, 24, 52, outfit);
    // Soft glowing mudra aura
    ctx.fillStyle = withAlpha(accent, 0x66 / 255);
    ctx.beginPath();
    ctx.arc(-24, 52, 9 + pulse * 4, 0, Math.PI * 2);
    ctx.arc(24, 52, 9 + pulse * 4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Walking swing
    const aSwing = easePendulum(stride) * 20;
    drawArm2d(-20, -28, -28 - aSwing * 0.5, 2, -22 - aSwing, 26, outfit);
    drawArm2d(20, -28, 28 + aSwing * 0.5, 2, 26 + aSwing, 22, outfit);
    if (config.rigId === 'seeker') {
      // Glowing Diya flame carried forward
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(28 + aSwing, 14, 5 + pulse * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore(); // end upper body breathing group

  // 5E. Head + Natural Tilt + Hair/Crown + Eye-Blink + Audio-Amplitude Lip/Mouth Sync
  ctx.save();
  ctx.translate(0, -44 + breathLiftY * 0.55);
  ctx.rotate(headTilt);

  // Neck
  ctx.fillStyle = skin;
  ctx.fillRect(-6, -6, 12, 14);

  // Head silhouette
  ctx.fillStyle = skin;
  ctx.strokeStyle = withAlpha(rim, 0x66 / 255);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, -24, 21, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Hair / Topknot / Crown Style by Rig
  ctx.fillStyle = config.rigId === 'sage' ? '#e2e8f0' : '#18181b';
  ctx.beginPath();
  ctx.arc(0, -28, 21.5, Math.PI * 1.02, Math.PI * 1.98);
  ctx.closePath();
  ctx.fill();
  if (config.rigId === 'sage') {
    // Dignified sage topknot + white beard + sacred tilak
    ctx.beginPath();
    ctx.arc(0, -50, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(-14, -14);
    ctx.quadraticCurveTo(0, 6, 14, -14);
    ctx.quadraticCurveTo(0, -4, -14, -14);
    ctx.fill();
    // Sacred vertical Tilak
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -35);
    ctx.lineTo(0, -27);
    ctx.stroke();
  } else if (config.rigId === 'educator') {
    // Clean minimal glasses frame
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-12, -29, 9, 6);
    ctx.strokeRect(3, -29, 9, 6);
    ctx.beginPath();
    ctx.moveTo(-3, -26);
    ctx.lineTo(3, -26);
    ctx.stroke();
  }

  // Expressive Eyes (with Procedural Auto-Blink Driver + natural periodic fallback blink)
  const blinkPhase = ((globalSec % 3.2) + 3.2) % 3.2;
  const autoBlink =
    blinkPhase > 3.02 ? Math.sin(((blinkPhase - 3.02) / 0.18) * Math.PI) : 0;
  const eyeScaleY = Math.max(0.08, 1 - Math.max(blink, autoBlink));
  ctx.fillStyle = '#0f172a';
  if (isMeditating) {
    // Peaceful closed meditative eye arcs
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(-7.5, -26, 3.5, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(7.5, -26, 3.5, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
  } else {
    ctx.save();
    ctx.translate(-7.5, -26);
    ctx.scale(1, eyeScaleY);
    ctx.beginPath();
    ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(7.5, -26);
    ctx.scale(1, eyeScaleY);
    ctx.beginPath();
    ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Audio-Amplitude Synced Mouth Articulation (Driven by animationDriverRegistry.ts)
  const mouthH = 1.6 + mouth * 6.8;
  const mouthW = 5.5 + (driverState.viseme === 'ee' ? 2.5 : driverState.viseme === 'oo' ? -1.4 : 0.8);
  ctx.fillStyle = mouth > 0.12 ? '#7f1d1d' : '#522920';
  ctx.beginPath();
  ctx.ellipse(0, -14.5, mouthW, mouthH * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  if (mouth > 0.35) {
    // Subtle inner highlight when speaking loudly
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(-mouthW * 0.55, -14.5 - mouthH * 0.38, mouthW * 1.1, 1.4);
  }

  ctx.restore(); // end head
  ctx.restore(); // end character rig

  // 6. Execute Any Registered External Animation Driver Custom Overlays (Future Lottie/Expression plugins)
  for (const overlayFn of driverState.customOverlayDraws) {
    try {
      ctx.save();
      overlayFn(ctx, { x, y, w: cardW, h: cardH });
      ctx.restore();
    } catch {
      // safe isolation
    }
  }

  ctx.restore();
}
