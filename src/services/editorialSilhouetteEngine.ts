/**
 * Premium Editorial Silhouette Walking Character Engine (60fps)
 * Inspired by Vox / Kurzgesagt documentary motion aesthetics:
 *   - ZERO stick-figures, ZERO cartoon eyes/faces, ZERO goofy bounce
 *   - Anatomically proportioned Bezier silhouettes with deep obsidian fill & golden/amber rim-light
 *   - Flowing cloth physics (Uttariya shawl / tailored coat hem) synced to stride phase
 *   - Soft ground reflection + 3-layer parallax documentary stage
 *   - 2 refined archetypes: 'vedic_seeker' (holding glowing brass Diya) & 'modern_traveler'
 */

import { withAlpha } from './blueprintCinematicFx';

export type EditorialSilhouetteArchetype = 'vedic_seeker' | 'modern_traveler';

export interface SilhouetteStageColors {
  accent: string;
  accentSecondary: string;
  isDark: boolean;
  cardBg: string;
  cardBorder: string;
}

/**
 * Detects whether a shot represents a life-journey, destiny, struggle, effort, or breakthrough
 * where the dignified walking Editorial Silhouette stage shines best.
 */
export function isJourneyBreakthroughShot(text: string, sceneType = ''): boolean {
  const lower = text.toLowerCase();
  if (sceneType === 'acharya_wisdom' || sceneType === 'obstacle_lock') return true;
  return /(व्यापार|बाधा|बाधाएं|बाधाएँ|रुकावट|रुकावटें|अड़चन|संघर्ष|चुनौती|कठिनाई|परेशानी|समस्या|यात्रा|पथ|रास्ता|मेहनत|किस्मत|भाग्य|सफलता|मंजिल|आगे बढ़|कदम|बदलाव|उन्नति|प्रगति|जीवन का सफर|सफर|obstacle|hurdle|stuck|blockage|business|journey|destiny|path|effort|struggle|breakthrough|milestone|walk|forward|rise|progress|future)/.test(
    lower,
  );
}

/**
 * Draws a single dignified, anatomically proportioned walking silhouette (no eyes/cartoon features)
 * with smooth Bezier torso/limbs, obsidian charcoal fill, warm golden rim-light edge,
 * and sinusoidal cloth physics (Uttariya or minimalist coat hem).
 */
function drawAnatomicalSilhouetteFigure(
  ctx: CanvasRenderingContext2D,
  opts: {
    archetype: EditorialSilhouetteArchetype;
    stridePhase: number;
    globalSec: number;
    rimColor: string;
    audioPulse: number;
    isReflection?: boolean;
  },
): void {
  const { archetype, stridePhase, globalSec, rimColor, audioPulse, isReflection = false } = opts;

  const swingA = Math.sin(stridePhase);
  const swingB = Math.sin(stridePhase + Math.PI);
  const liftA = Math.max(0, Math.cos(stridePhase)) * 11;
  const liftB = Math.max(0, Math.cos(stridePhase + Math.PI)) * 11;
  // Dignified minimal vertical center-of-mass gait rise (never bouncy!)
  const bodyRise = -Math.abs(Math.sin(stridePhase)) * 4.5;
  const clothLag = Math.sin(stridePhase - 0.85) * 9 + Math.sin(globalSec * 3.1) * 3.5;

  ctx.save();
  ctx.translate(0, bodyRise);

  const fillCol = isReflection ? 'rgba(10, 12, 18, 0.34)' : '#0E1016';
  ctx.fillStyle = fillCol;
  ctx.strokeStyle = isReflection ? 'transparent' : rimColor;
  ctx.lineWidth = isReflection ? 0 : 2.2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (!isReflection) {
    ctx.shadowColor = rimColor;
    ctx.shadowBlur = 12 + audioPulse * 10;
  }

  // Helper to draw an anatomical tapered Bezier leg (thigh -> knee -> calf -> shoe)
  const drawLeg = (swing: number, footLift: number, isBack: boolean) => {
    const hipX = isBack ? -4 : 3;
    const hipY = 18;
    const kneeX = hipX + swing * 22 + 5;
    const kneeY = 58 - footLift * 0.45;
    const ankleX = hipX + swing * 36;
    const ankleY = 98 - footLift;

    ctx.save();
    if (isBack && !isReflection) {
      ctx.fillStyle = '#08090D';
      ctx.shadowBlur = 5;
    }
    ctx.beginPath();
    ctx.moveTo(hipX - 10, hipY);
    ctx.quadraticCurveTo(kneeX - 8, kneeY, ankleX - 5, ankleY);
    // Refined shoe silhouette
    ctx.lineTo(ankleX + 14, ankleY + 5);
    ctx.quadraticCurveTo(ankleX + 16, ankleY - 1, ankleX + 6, ankleY - 4);
    ctx.quadraticCurveTo(kneeX + 9, kneeY, hipX + 11, hipY);
    ctx.closePath();
    ctx.fill();
    if (!isReflection && !isBack) {
      // Crisp directional golden rim on front edge of leading leg
      ctx.beginPath();
      ctx.moveTo(hipX + 10, hipY + 4);
      ctx.quadraticCurveTo(kneeX + 9, kneeY, ankleX + 6, ankleY - 3);
      ctx.stroke();
    }
    ctx.restore();
  };

  // 1. Back Leg
  drawLeg(swingB, liftB, true);

  // 2. Flowing Cloth Physics Layer (Behind Torso: Vedic Uttariya Shawl OR Editorial Coat Tail)
  ctx.save();
  ctx.beginPath();
  if (archetype === 'vedic_seeker') {
    // Graceful traditional Uttariya shawl drifting behind shoulder
    ctx.moveTo(-6, -42);
    ctx.bezierCurveTo(
      -34,
      -30 + clothLag * 0.35,
      -54 + clothLag * 0.6,
      8,
      -62 + clothLag,
      44,
    );
    ctx.quadraticCurveTo(-44 + clothLag * 0.5, 48, -26 + clothLag * 0.3, 30);
    ctx.bezierCurveTo(-18, 12, -12, -14, 2, -26);
  } else {
    // Tailored modern editorial trench coat back hem swaying cleanly
    ctx.moveTo(-11, -24);
    ctx.bezierCurveTo(-24, 6, -34 + clothLag * 0.55, 42, -38 + clothLag * 0.85, 68);
    ctx.quadraticCurveTo(-16 + clothLag * 0.35, 72, 2, 60);
    ctx.lineTo(0, -18);
  }
  ctx.closePath();
  ctx.fillStyle = isReflection ? 'rgba(10, 12, 18, 0.25)' : '#141722';
  ctx.fill();
  if (!isReflection) {
    ctx.strokeStyle = withAlpha(rimColor, 0x99 / 255);
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  ctx.restore();

  // 3. Back Arm
  ctx.save();
  const backArmSwing = swingA * 18;
  ctx.beginPath();
  ctx.moveTo(-6, -36);
  ctx.quadraticCurveTo(-14 - backArmSwing * 0.5, -6, -12 - backArmSwing, 18);
  ctx.lineWidth = 11;
  ctx.strokeStyle = isReflection ? 'rgba(10, 12, 18, 0.25)' : '#090B10';
  ctx.shadowBlur = 0;
  ctx.stroke();
  ctx.restore();

  // 4. Front Leg
  drawLeg(swingA, liftA, false);

  // 5. Dignified Anatomical Torso (Kurta/Dhoti taper for Vedic OR Tailored Coat for Modern)
  ctx.beginPath();
  if (archetype === 'vedic_seeker') {
    ctx.moveTo(-14, -44);
    ctx.quadraticCurveTo(2, -48, 16, -42); // dignified shoulders
    ctx.bezierCurveTo(20, -14, 18, 16, 22, 48); // flowing kurta front
    ctx.quadraticCurveTo(2, 54, -18, 46);
    ctx.bezierCurveTo(-16, 14, -18, -14, -14, -44);
  } else {
    ctx.moveTo(-15, -45);
    ctx.quadraticCurveTo(2, -49, 17, -42); // structured modern shoulders
    ctx.bezierCurveTo(18, -12, 16, 20, 20, 56); // sleek tailored coat front
    ctx.quadraticCurveTo(0, 60, -16, 54);
    ctx.bezierCurveTo(-16, 18, -18, -12, -15, -45);
  }
  ctx.closePath();
  ctx.fill();

  // Crisp golden rim highlight along front chest & shoulder silhouette
  if (!isReflection) {
    ctx.beginPath();
    ctx.moveTo(2, -47);
    ctx.quadraticCurveTo(14, -46, 17, -38);
    ctx.bezierCurveTo(19, -12, 18, 18, 20, 48);
    ctx.stroke();
  }

  // 6. Refined Profile Head & Neck (NO eyes, NO cartoon mouth — pure sculpted silhouette)
  ctx.beginPath();
  // Neck
  ctx.moveTo(-5, -45);
  ctx.lineTo(-4, -56);
  ctx.lineTo(8, -56);
  ctx.lineTo(10, -44);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  // Sculpted profile cranium facing gently right
  ctx.ellipse(2, -69, 13.5, 16, 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Subtle nose/brow profile edge & optional traditional shikha/bun for Vedic Seeker
  if (archetype === 'vedic_seeker') {
    ctx.beginPath();
    ctx.arc(-9, -76, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!isReflection) {
    ctx.beginPath();
    ctx.arc(2, -69, 14, -Math.PI * 0.42, Math.PI * 0.35);
    ctx.stroke();
  }

  // 7. Leading Arm + Glowing Brass Diya (Vedic) OR Dignified Stride Arm (Modern)
  if (archetype === 'vedic_seeker') {
    const handX = 36 + Math.sin(stridePhase * 0.5) * 2.5;
    const handY = -12 + Math.cos(stridePhase) * 2;
    ctx.beginPath();
    ctx.moveTo(9, -36);
    ctx.quadraticCurveTo(18, -12, handX, handY);
    ctx.lineWidth = 11;
    ctx.strokeStyle = fillCol;
    ctx.stroke();

    if (!isReflection) {
      // Rim-light along forearm
      ctx.beginPath();
      ctx.moveTo(13, -34);
      ctx.quadraticCurveTo(21, -14, handX, handY - 3);
      ctx.lineWidth = 2;
      ctx.strokeStyle = rimColor;
      ctx.stroke();

      // Glowing Brass Diya / Lantern held gently forward
      const diyaX = handX + 11;
      const diyaY = handY - 2;
      const flicker = Math.sin(globalSec * 12) * 0.09 + audioPulse * 0.22;

      // Radial golden light pool illuminating the seeker & path ahead
      ctx.save();
      ctx.shadowBlur = 0;
      const lightPool = ctx.createRadialGradient(
        diyaX,
        diyaY - 12,
        4,
        diyaX + 26,
        diyaY + 24,
        145 * (1 + flicker * 0.35),
      );
      lightPool.addColorStop(0, 'rgba(254, 240, 138, 0.62)');
      lightPool.addColorStop(0.28, 'rgba(245, 158, 11, 0.28)');
      lightPool.addColorStop(0.7, 'rgba(245, 158, 11, 0.06)');
      lightPool.addColorStop(1, 'transparent');
      ctx.fillStyle = lightPool;
      ctx.beginPath();
      ctx.arc(diyaX + 18, diyaY + 14, 155, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Brass Diya bowl
      ctx.fillStyle = '#D97706';
      ctx.beginPath();
      ctx.moveTo(diyaX - 11, diyaY);
      ctx.quadraticCurveTo(diyaX, diyaY + 9, diyaX + 12, diyaY);
      ctx.closePath();
      ctx.fill();

      // Living flame teardrop
      const flameH = 17 * (1 + flicker);
      ctx.fillStyle = '#FEF08A';
      ctx.shadowColor = '#F59E0B';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(diyaX, diyaY - flameH);
      ctx.quadraticCurveTo(diyaX + 6.5, diyaY - flameH * 0.3, diyaX, diyaY - 1);
      ctx.quadraticCurveTo(diyaX - 6.5, diyaY - flameH * 0.3, diyaX, diyaY - flameH);
      ctx.fill();
    }
  } else {
    // Modern Editorial Traveler: dignified natural forward-arm stride
    const armSwing = swingB * 19;
    ctx.beginPath();
    ctx.moveTo(8, -36);
    ctx.quadraticCurveTo(16 + armSwing * 0.45, -8, 12 + armSwing, 18);
    ctx.lineWidth = 11;
    ctx.strokeStyle = fillCol;
    ctx.stroke();

    if (!isReflection) {
      ctx.beginPath();
      ctx.moveTo(12, -34);
      ctx.quadraticCurveTo(20 + armSwing * 0.45, -8, 16 + armSwing, 16);
      ctx.lineWidth = 2;
      ctx.strokeStyle = rimColor;
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Renders the full 3-Layer Parallax Editorial Silhouette Documentary Stage inside a sleek
 * cinema card (far horizon -> illuminated pathway + footsteps + reflection -> silhouette -> bokeh).
 */
export function drawEditorialSilhouetteStage(params: {
  ctx: CanvasRenderingContext2D;
  cx: number;
  cy: number;
  cardW: number;
  cardH: number;
  archetype: EditorialSilhouetteArchetype;
  colors: SilhouetteStageColors;
  globalSec: number;
  localSec: number;
  audioPulse: number;
  dramaticMode?: boolean;
}): void {
  const {
    ctx,
    cx,
    cy,
    cardW,
    cardH,
    archetype,
    colors,
    globalSec,
    localSec,
    audioPulse,
    dramaticMode = false,
  } = params;
  const x = cx - cardW / 2;
  const y = cy - cardH / 2;
  const rimColor = dramaticMode
    ? colors.accent || '#F43F5E'
    : archetype === 'vedic_seeker'
      ? '#FBBF24'
      : colors.accent;
  const secondaryRim = dramaticMode ? colors.accentSecondary || '#38BDF8' : colors.accentSecondary;

  ctx.save();

  // Seamless Full-Frame Edge-Less Stage (NO rounded rectangular box, NO drop-shadow card, NO border stroke!)
  // Soft atmospheric horizon halo blending organically into the active scene backdrop
  const horizonY = y + cardH * 0.72;
  const haloR = Math.max(cardW, cardH) * (0.48 + audioPulse * (dramaticMode ? 0.1 : 0.06));
  const halo = ctx.createRadialGradient(
    cx + cardW * 0.14,
    horizonY - cardH * 0.1,
    10,
    cx + cardW * 0.14,
    horizonY - cardH * 0.1,
    haloR,
  );
  halo.addColorStop(
    0,
    dramaticMode
      ? withAlpha(rimColor, 0x48 / 255)
      : archetype === 'vedic_seeker'
        ? 'rgba(251, 191, 36, 0.36)'
        : withAlpha(rimColor, 0x38 / 255),
  );
  halo.addColorStop(
    0.48,
    dramaticMode
      ? withAlpha(secondaryRim, 0x1a / 255)
      : archetype === 'vedic_seeker'
        ? 'rgba(217, 119, 6, 0.12)'
        : withAlpha(secondaryRim, 0x14 / 255),
  );
  halo.addColorStop(1, 'transparent');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx + cardW * 0.14, horizonY - cardH * 0.1, haloR, 0, Math.PI * 2);
  ctx.fill();

  // Dramatic 2D subtle horizontal kinetic wind-streaks (memory-safe count)
  if (dramaticMode) {
    ctx.save();
    const streakCount = cardW > 520 ? 9 : 6;
    for (let s = 0; s < streakCount; s++) {
      const sy = y + cardH * (0.14 + ((s * 0.17) % 0.56));
      const len = cardW * (0.18 + (s % 3) * 0.09);
      const speed = 150 + (s % 4) * 55;
      const sx = x + cardW - (((globalSec * speed + s * 97) % (cardW + len)) - len * 0.2);
      ctx.strokeStyle = s % 2 === 0 ? withAlpha(rimColor, 0x42 / 255) : withAlpha(secondaryRim, 0x3a / 255);
      ctx.lineWidth = s % 3 === 0 ? 2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - len, sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- LAYER 1 (Far Parallax): Distant Temple Shikharas / Mountains fading cleanly at edges ----------
  const farShift = (globalSec * (dramaticMode ? 24 : 14)) % (cardW * 0.5);
  ctx.save();
  const farGrad = ctx.createLinearGradient(x, horizonY, x + cardW, horizonY);
  const farBase = dramaticMode
    ? 'rgba(11, 8, 26, 0.62)'
    : archetype === 'vedic_seeker'
      ? 'rgba(20, 13, 24, 0.52)'
      : 'rgba(10, 18, 34, 0.56)';
  farGrad.addColorStop(0, 'transparent');
  farGrad.addColorStop(0.14, farBase);
  farGrad.addColorStop(0.86, farBase);
  farGrad.addColorStop(1, 'transparent');
  ctx.fillStyle = farGrad;
  if (archetype === 'vedic_seeker') {
    const archSpan = cardW * 0.25;
    for (let i = -1; i < 6; i++) {
      const ax = x + i * archSpan - farShift * 0.5;
      const shikharaH = cardH * (i % 2 === 0 ? 0.34 : 0.24);
      ctx.beginPath();
      ctx.moveTo(ax, horizonY);
      ctx.lineTo(ax + archSpan * 0.28, horizonY - shikharaH * 0.68);
      ctx.quadraticCurveTo(
        ax + archSpan * 0.5,
        horizonY - shikharaH,
        ax + archSpan * 0.72,
        horizonY - shikharaH * 0.68,
      );
      ctx.lineTo(ax + archSpan, horizonY);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    const peakSpan = cardW * 0.32;
    for (let i = -1; i < 5; i++) {
      const px = x + i * peakSpan - farShift * 0.5;
      const ph = cardH * (i % 2 === 0 ? 0.3 : 0.21);
      ctx.beginPath();
      ctx.moveTo(px - 20, horizonY);
      ctx.lineTo(px + peakSpan * 0.48, horizonY - ph);
      ctx.lineTo(px + peakSpan + 20, horizonY);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();

  // ---------- LAYER 2 (Mid Parallax): Feathered Edge-Less Illuminated Pathway & Footsteps ----------
  ctx.save();
  const groundH = Math.max(40, y + cardH - horizonY);
  const groundGrad = ctx.createLinearGradient(x, horizonY, x, y + cardH);
  groundGrad.addColorStop(
    0,
    dramaticMode
      ? 'rgba(24, 11, 36, 0.72)'
      : archetype === 'vedic_seeker'
        ? 'rgba(35, 22, 16, 0.66)'
        : 'rgba(13, 23, 41, 0.68)',
  );
  groundGrad.addColorStop(0.65, 'rgba(6, 7, 17, 0.34)');
  groundGrad.addColorStop(1, 'transparent');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(x, horizonY, cardW, groundH);

  // Glowing feathered horizon line (fades gently at left & right edges — zero hard box edge)
  const horizonLineGrad = ctx.createLinearGradient(x, horizonY, x + cardW, horizonY);
  const hLineCol = dramaticMode ? withAlpha(secondaryRim, 0xaa / 255) : withAlpha(rimColor, 0x88 / 255);
  horizonLineGrad.addColorStop(0, 'transparent');
  horizonLineGrad.addColorStop(0.15, hLineCol);
  horizonLineGrad.addColorStop(0.85, hLineCol);
  horizonLineGrad.addColorStop(1, 'transparent');
  ctx.strokeStyle = horizonLineGrad;
  ctx.lineWidth = dramaticMode ? 2.4 : 2;
  ctx.beginPath();
  ctx.moveTo(x, horizonY);
  ctx.lineTo(x + cardW, horizonY);
  ctx.stroke();

  // Moving architectural step markers fading cleanly downward
  const midShift = (globalSec * (dramaticMode ? 76 : 52)) % (cardW * 0.16);
  const stepGrad = ctx.createLinearGradient(x, horizonY, x, y + cardH);
  stepGrad.addColorStop(0, withAlpha(rimColor, 0.188));
  stepGrad.addColorStop(0.75, withAlpha(rimColor, 0.063));
  stepGrad.addColorStop(1, 'transparent');
  ctx.strokeStyle = stepGrad;
  ctx.lineWidth = 1.5;
  for (let i = -1; i < 9; i++) {
    const sx = x + i * (cardW * 0.16) - midShift;
    if (sx < x + cardW * 0.06 || sx > x + cardW * 0.94) continue;
    ctx.beginPath();
    ctx.moveTo(sx, horizonY + 2);
    ctx.lineTo(sx - 28, y + cardH * 0.94);
    ctx.stroke();
  }

  // Soft glowing footsteps fading behind the traveler
  const figX = x + cardW * 0.44 + Math.min(1, localSec * 0.25) * cardW * 0.04;
  const footGroundY = horizonY + groundH * 0.34;
  for (let f = 1; f <= 4; f++) {
    const fx = figX - f * (cardW * 0.085) - ((globalSec * 52) % (cardW * 0.085)) * 0.6;
    if (fx < x + cardW * 0.08) continue;
    const alpha = Math.max(0, 0.32 - f * 0.07);
    ctx.fillStyle = dramaticMode
      ? `rgba(244, 63, 94, ${alpha.toFixed(2)})`
      : archetype === 'vedic_seeker'
        ? `rgba(251, 191, 36, ${alpha.toFixed(2)})`
        : `rgba(56, 189, 248, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(fx, footGroundY + 2, 11, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // ---------- LAYER 3: Soft Ground Reflection + Dignified Walking Silhouette ----------
  const figScale = (cardH / 320) * 1.12;
  const stridePhase = globalSec * (dramaticMode ? 2.65 : 2.15);

  // Soft inverted reflection on illuminated path
  ctx.save();
  ctx.translate(figX, footGroundY + 4);
  ctx.scale(figScale, -figScale * 0.32);
  ctx.translate(0, -100);
  drawAnatomicalSilhouetteFigure(ctx, {
    archetype,
    stridePhase,
    globalSec,
    rimColor,
    audioPulse,
    isReflection: true,
  });
  ctx.restore();

  // Soft ground contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.beginPath();
  ctx.ellipse(figX, footGroundY + 2, 34 * figScale, 6 * figScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main Sculpted Walking Silhouette
  ctx.save();
  ctx.translate(figX, footGroundY - 100 * figScale);
  ctx.scale(figScale, figScale);
  drawAnatomicalSilhouetteFigure(ctx, {
    archetype,
    stridePhase,
    globalSec,
    rimColor,
    audioPulse: dramaticMode ? Math.min(1, audioPulse + 0.25) : audioPulse,
    isReflection: false,
  });
  ctx.restore();

  // ---------- Foreground Parallax Bokeh & Sparks ----------
  const fgCount = cardW > 520 ? 14 : 9;
  for (let i = 0; i < fgCount; i++) {
    const seed = i * 53.7;
    const px =
      x + (((Math.sin(seed) * 0.5 + 0.5) * cardW - globalSec * (44 + (i % 4) * 18)) % cardW + cardW) % cardW;
    const py =
      y +
      (((Math.cos(seed * 1.4) * 0.5 + 0.5) * cardH - globalSec * (12 + (i % 3) * 6)) % cardH + cardH) %
        cardH;
    const br = 2 + (i % 4) * 1.4 + audioPulse * 1.2;
    ctx.fillStyle = dramaticMode
      ? i % 2 === 0
        ? withAlpha(rimColor, 0x42 / 255)
        : withAlpha(secondaryRim, 0x38 / 255)
      : archetype === 'vedic_seeker'
        ? 'rgba(254, 240, 138, 0.26)'
        : withAlpha(rimColor, 0x28 / 255);
    ctx.beginPath();
    ctx.arc(px, py, br, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
