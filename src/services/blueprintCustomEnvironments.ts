/**
 * OmniFlow Blueprint Custom Environments, Intrinsic Background Palettes & Procedural Scene Stamps
 *
 * Pure 60fps HTML5 Canvas 2D helper module for `blueprint2dSceneEngine.ts`:
 *  - Intrinsic daylight / indoor / twilight / cosmic palettes for all 13 built-in backgrounds
 *    (stops global primaryBg/secondaryBg from washing out distinct per-shot locations)
 *  - Dynamic multi-layer procedural custom environment renderer for `background: "custom"`
 *    triggered by Hindi / Hinglish / English keywords across 14+ real & fantasy worlds
 *  - Lightweight procedural crowd, stadium floodlights, train platform, market stall,
 *    city street & space/fantasy stamps (zero ctx.filter, <80 fast path ops/frame)
 */

import { BlueprintBackgroundId, BlueprintShotSpec } from './mp4DirectorService';
import { computeWrappedParallaxOffsetPx, withAlpha } from './blueprintCinematicFx';

export interface BackgroundPaletteSpec {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  floorTop: string;
  floorBottom: string;
  rimColor: string;
  isDaylight: boolean;
  useGlobalBg?: boolean;
}

export const BUILTIN_BACKGROUND_PALETTES: Record<BlueprintBackgroundId, BackgroundPaletteSpec> = {
  temple: {
    skyTop: '#2E1437',
    skyMid: '#7C2D12',
    skyBottom: '#D97706',
    floorTop: '#5C2C16',
    floorBottom: '#1F0F0A',
    rimColor: '#FDE68A',
    isDaylight: false,
  },
  study_room: {
    skyTop: '#3B2820',
    skyMid: '#5C3D2E',
    skyBottom: '#785038',
    floorTop: '#4A2E1F',
    floorBottom: '#23150E',
    rimColor: '#FEF08A',
    isDaylight: false,
  },
  classroom: {
    skyTop: '#E8F0E8',
    skyMid: '#DCE7DB',
    skyBottom: '#CBD9C8',
    floorTop: '#B5895A',
    floorBottom: '#7D5A36',
    rimColor: '#FFFFFF',
    isDaylight: true,
  },
  office: {
    skyTop: '#1E3A5F',
    skyMid: '#3B6B9B',
    skyBottom: '#7FB2D9',
    floorTop: '#334155',
    floorBottom: '#1E293B',
    rimColor: '#BAE6FD',
    isDaylight: true,
  },
  modern_office: {
    skyTop: '#38BDF8',
    skyMid: '#93C5FD',
    skyBottom: '#E0F2FE',
    floorTop: '#CBD5E1',
    floorBottom: '#64748B',
    rimColor: '#FFFFFF',
    isDaylight: true,
  },
  tech_lab: {
    skyTop: '#061B29',
    skyMid: '#0D3349',
    skyBottom: '#114B68',
    floorTop: '#0B2233',
    floorBottom: '#040D16',
    rimColor: '#38BDF8',
    isDaylight: false,
  },
  home_living: {
    skyTop: '#F3E5D0',
    skyMid: '#E6CFAF',
    skyBottom: '#D7B78E',
    floorTop: '#8C5B38',
    floorBottom: '#57361E',
    rimColor: '#FEF3C7',
    isDaylight: true,
  },
  nature_hills: {
    skyTop: '#0284C7',
    skyMid: '#38BDF8',
    skyBottom: '#BAE6FD',
    floorTop: '#16A34A',
    floorBottom: '#14532D',
    rimColor: '#FEF9C3',
    isDaylight: true,
  },
  nature_garden: {
    skyTop: '#38BDF8',
    skyMid: '#7DD3FC',
    skyBottom: '#FEF3C7',
    floorTop: '#22C55E',
    floorBottom: '#15803D',
    rimColor: '#FEF08A',
    isDaylight: true,
  },
  sunrise_peak: {
    skyTop: '#312E81',
    skyMid: '#EA580C',
    skyBottom: '#FDE047',
    floorTop: '#431407',
    floorBottom: '#1C0A05',
    rimColor: '#FDE68A',
    isDaylight: true,
  },
  cosmos: {
    skyTop: '#05081A',
    skyMid: '#13163B',
    skyBottom: '#1E1B4B',
    floorTop: '#0F172A',
    floorBottom: '#030612',
    rimColor: '#A78BFA',
    isDaylight: false,
  },
  minimal_studio: {
    skyTop: '#0F172A',
    skyMid: '#1E293B',
    skyBottom: '#0F172A',
    floorTop: '#1E293B',
    floorBottom: '#090D16',
    rimColor: '#E2E8F0',
    isDaylight: false,
    useGlobalBg: true,
  },
  abstract_glow: {
    skyTop: '#0B1020',
    skyMid: '#181E38',
    skyBottom: '#090C18',
    floorTop: '#111827',
    floorBottom: '#050811',
    rimColor: '#FDE68A',
    isDaylight: false,
    useGlobalBg: true,
  },
  blank_canvas: {
    skyTop: '#F8FAFC',
    skyMid: '#F8FAFC',
    skyBottom: '#F1F5F9',
    floorTop: '#F1F5F9',
    floorBottom: '#E2E8F0',
    rimColor: '#38BDF8',
    isDaylight: true,
  },
  custom: {
    skyTop: '#1D4ED8',
    skyMid: '#60A5FA',
    skyBottom: '#DBEAFE',
    floorTop: '#475569',
    floorBottom: '#1E293B',
    rimColor: '#F8FAFC',
    isDaylight: true,
  },
};

export type DynamicCustomWorldId =
  | 'playground_stadium'
  | 'shopping_mall'
  | 'gym_fitness'
  | 'game_parlor'
  | 'city_street'
  | 'shop_market'
  | 'police_station'
  | 'hospital_clinic'
  | 'railway_station'
  | 'village_rural'
  | 'courtroom'
  | 'fantasy_kingdom'
  | 'space_station'
  | 'cafe_kitchen'
  | 'custom_generic';

function drawRRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawWrappedParallaxBand(
  ctx: CanvasRenderingContext2D,
  tileSpanPx: number,
  rawParallaxPx: number,
  drawTile: () => void,
  maxVisibleRightPx = tileSpanPx,
): void {
  const span = Math.max(1, tileSpanPx);
  const baseOffset = computeWrappedParallaxOffsetPx(rawParallaxPx, span);
  for (let k = 0; k <= 2; k++) {
    const tileX = baseOffset + k * span;
    if (tileX > maxVisibleRightPx + span * 0.45 || tileX + span < -span * 0.45) continue;
    ctx.save();
    ctx.translate(tileX, 0);
    drawTile();
    ctx.restore();
  }
}

/**
 * Detects a rich procedural world from shot customScenePrompt, title, badge, and narration
 * across English, Hindi Devanagari, and Hinglish keywords.
 */
export function detectDynamicCustomWorld(shot: BlueprintShotSpec): DynamicCustomWorldId {
  const text = `${shot.customScenePrompt || ''} ${shot.visual || ''} ${shot.title || ''} ${shot.badge || ''} ${shot.narration || ''}`.toLowerCase();

  if (/(playground|stadium|cricket|football|soccer|basketball|pitch|sports?\s*ground|खेल\s*का\s*मैदान|मैदान|स्टेडियम|क्रिकेट|फुटबॉल|खेल)/i.test(text)) {
    return 'playground_stadium';
  }
  if (/(shopping\s*mall|\bmall\b|plaza|showroom|escalator|मॉल|शॉपिंग\s*मॉल|शॉपिंग)/i.test(text)) {
    return 'shopping_mall';
  }
  if (/(gym|fitness|workout|dumbbell|treadmill|weightlift|bodybuild|जिम|कसरत|व्यायाम|फिटनेस)/i.test(text)) {
    return 'gym_fitness';
  }
  if (/(game\s*parl?o?r|arcade|gaming\s*zone|esports|video\s*game|console|गेम\s*पार्लर|आर्केड|गेमिंग|वीडियो\s*गेम)/i.test(text)) {
    return 'game_parlor';
  }
  if (/(police\s*station|\bpolice\b|thana|constable|inspector|jail|पुलिस\s*स्टेशन|थाना|पुलिस|इंस्पेक्टर)/i.test(text)) {
    return 'police_station';
  }
  if (/\b(hospital|clinic|doctor|nurse|ambulance|pharmacy|ward)\b|(अस्पताल|क्लीनिक|डॉक्टर|दवाखाना|मरीज)/i.test(text)) {
    return 'hospital_clinic';
  }
  if (/(railway|train|station|platform|metro|locomotive|रेलवे|स्टेशन|ट्रेन|रेलगाड़ी|प्लेटफॉर्म|मेट्रो)/i.test(text)) {
    return 'railway_station';
  }
  if (/(courtroom|\bcourt\b|judge|lawyer|advocate|verdict|gavel|अदालत|कोर्ट|न्यायालय|जज|वकील)/i.test(text)) {
    return 'courtroom';
  }
  if (/(shop|market|bazaar|bazar|store|grocery|kirana|vendor|stall|दुकान|बाज़ार|बाजार|मार्केट|सब्ज़ी\s*मंडी|मंडी)/i.test(text)) {
    return 'shop_market';
  }
  if (/(village|gaon|farm|field|khet|farmer|countryside|rural|गाँव|गांव|खेत|किसान|देहात)/i.test(text)) {
    return 'village_rural';
  }
  if (/(city|street|road|highway|traffic|downtown|crosswalk|urban|शहर|सड़क|गली|चौराहा|ट्रैफिक)/i.test(text)) {
    return 'city_street';
  }
  if (/(spaceship|space\s*station|mars|astronaut|sci[\s-]*fi|orbit|rocket\s*bay|अंतरिक्ष\s*यान|स्पेस\s*स्टेशन)/i.test(text)) {
    return 'space_station';
  }
  if (/(fantasy|magic|kingdom|castle|palace|dragon|fairy|enchanted|जादुई|महल|राजमहल|परी|राजा|किला)/i.test(text)) {
    return 'fantasy_kingdom';
  }
  if (/(kitchen|cafe|coffee|restaurant|bakery|hotel|dining|रसोई|किचन|कैफे|रेस्टोरेंट|होटल|चाय)/i.test(text)) {
    return 'cafe_kitchen';
  }
  return 'custom_generic';
}

// ---------- Lightweight Reusable Procedural Stamps (60 FPS Mobile Safe) ----------

export function drawCrowdSilhouettesStamp(
  ctx: CanvasRenderingContext2D,
  xStart: number,
  xEnd: number,
  baseY: number,
  count: number,
  color: string,
  globalSec: number,
  scale = 1,
): void {
  const span = Math.max(20, xEnd - xStart);
  const step = span / Math.max(1, count);
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const px = xStart + step * (i + 0.5);
    const hVar = (i % 3) * 3.5 * scale;
    const bob = Math.sin(globalSec * 2.6 + i * 1.1) * 1.5 * scale;
    const headR = 5.2 * scale;
    const headY = baseY - 19 * scale - hVar + bob;
    ctx.beginPath();
    ctx.arc(px, headY, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(px, baseY - 4 * scale + bob * 0.4, 9.5 * scale, 11 * scale, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }
}

export function drawStadiumFloodlightsStamp(
  ctx: CanvasRenderingContext2D,
  width: number,
  horizonY: number,
  globalSec: number,
): void {
  const towers = [width * 0.14, width * 0.86];
  towers.forEach((tx, idx) => {
    const topY = horizonY - width * 0.38;
    // Steel mast
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(tx, horizonY - 16);
    ctx.lineTo(tx, topY);
    ctx.stroke();

    // Floodlight bank
    drawRRect(ctx, tx - 24, topY - 14, 48, 18, 4);
    ctx.fillStyle = '#334155';
    ctx.fill();

    // Soft light cone
    const pulse = 0.85 + Math.sin(globalSec * 1.8 + idx) * 0.08;
    const cone = ctx.createRadialGradient(tx, topY - 4, 4, tx, topY + 60, width * 0.28);
    cone.addColorStop(0, `rgba(254, 249, 195, ${(0.55 * pulse).toFixed(2)})`);
    cone.addColorStop(0.45, 'rgba(254, 240, 138, 0.16)');
    cone.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.arc(tx, topY + 12, width * 0.28, 0, Math.PI * 2);
    ctx.fill();

    // Bulb grid
    ctx.fillStyle = '#FEF9C3';
    for (let b = 0; b < 4; b++) {
      ctx.beginPath();
      ctx.arc(tx - 15 + b * 10, topY - 5, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

export function drawTrainPlatformStamp(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  horizonY: number,
  pxMid: number,
): void {
  drawWrappedParallaxBand(ctx, width, pxMid * 0.7, () => {
    // Sleek train coach resting beside platform
    const trainY = horizonY - height * 0.19;
    const trainH = height * 0.18;
    drawRRect(ctx, width * 0.04, trainY, width * 0.92, trainH, 14);
    ctx.fillStyle = '#1D4ED8';
    ctx.fill();
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(width * 0.04, trainY + trainH * 0.16, width * 0.92, trainH * 0.34);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(width * 0.04, trainY + trainH * 0.56, width * 0.92, 6);

    // Train windows
    const winCount = 7;
    const winW = (width * 0.8) / winCount - 10;
    for (let i = 0; i < winCount; i++) {
      const wx = width * 0.08 + i * ((width * 0.82) / winCount);
      drawRRect(ctx, wx, trainY + trainH * 0.2, winW, trainH * 0.24, 5);
      ctx.fillStyle = '#38BDF8';
      ctx.fill();
      ctx.strokeStyle = '#1E3A8A';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  });
}

export function drawMarketStallsStamp(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  horizonY: number,
  pxMid: number,
): void {
  drawWrappedParallaxBand(ctx, width, pxMid, () => {
    const stalls = [
      { x: width * 0.05, w: width * 0.28, colorA: '#DC2626', colorB: '#FEF3C7', label: 'SHOP' },
      { x: width * 0.36, w: width * 0.28, colorA: '#0D9488', colorB: '#F0FDFA', label: 'BAZAAR' },
      { x: width * 0.67, w: width * 0.28, colorA: '#D97706', colorB: '#FFFBEB', label: 'STORE' },
    ];
    stalls.forEach((st) => {
      const topY = horizonY - height * 0.24;
      const stallH = height * 0.24;
      // Shop interior
      ctx.fillStyle = '#3B2316';
      ctx.fillRect(st.x, topY + 26, st.w, stallH - 26);
      // Warm lit shelves inside
      ctx.fillStyle = '#F59E0B55';
      ctx.fillRect(st.x + 8, topY + 34, st.w - 16, stallH * 0.42);
      // Wooden counter
      ctx.fillStyle = '#78350F';
      ctx.fillRect(st.x - 2, horizonY - 26, st.w + 4, 26);
      // Stacked colorful goods/crates
      const crateColors = ['#EF4444', '#22C55E', '#FACC15', '#F97316'];
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = crateColors[c % crateColors.length];
        ctx.beginPath();
        ctx.arc(st.x + 14 + c * ((st.w - 28) / 3), horizonY - 30, 8, 0, Math.PI * 2);
        ctx.fill();
      }
      // Striped canvas awning
      const stripes = 6;
      const sw = (st.w + 8) / stripes;
      for (let s = 0; s < stripes; s++) {
        ctx.fillStyle = s % 2 === 0 ? st.colorA : st.colorB;
        ctx.fillRect(st.x - 4 + s * sw, topY, sw + 0.5, 28);
        ctx.beginPath();
        ctx.arc(st.x - 4 + s * sw + sw / 2, topY + 28, sw / 2, 0, Math.PI);
        ctx.fill();
      }
    });
  });
}

export function drawSpaceFantasyStamp(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  horizonY: number,
  globalSec: number,
  mode: 'fantasy' | 'space',
): void {
  const cx = width * 0.5;
  if (mode === 'fantasy') {
    // Glowing aurora ribbon
    const aur = ctx.createLinearGradient(0, height * 0.1, width, height * 0.36);
    aur.addColorStop(0, 'rgba(52, 211, 153, 0.25)');
    aur.addColorStop(0.5, 'rgba(167, 139, 250, 0.32)');
    aur.addColorStop(1, 'rgba(244, 114, 182, 0.25)');
    ctx.fillStyle = aur;
    ctx.beginPath();
    ctx.moveTo(0, height * 0.24);
    ctx.quadraticCurveTo(width * 0.3, height * 0.12 + Math.sin(globalSec) * 12, width * 0.65, height * 0.26);
    ctx.quadraticCurveTo(width * 0.85, height * 0.32, width, height * 0.18);
    ctx.lineTo(width, height * 0.34);
    ctx.quadraticCurveTo(width * 0.5, height * 0.42, 0, height * 0.32);
    ctx.closePath();
    ctx.fill();

    // Fairytale castle silhouette on distant ridge
    const castleX = cx;
    const castleBaseY = horizonY - 12;
    ctx.fillStyle = '#312E81';
    ctx.fillRect(castleX - 74, castleBaseY - 78, 148, 78);
    [-68, -26, 26, 68].forEach((off, idx) => {
      const th = idx === 1 || idx === 2 ? 124 : 96;
      ctx.fillStyle = '#3730A3';
      ctx.fillRect(castleX + off - 14, castleBaseY - th, 28, th);
      ctx.fillStyle = '#EC4899';
      ctx.beginPath();
      ctx.moveTo(castleX + off - 18, castleBaseY - th);
      ctx.lineTo(castleX + off, castleBaseY - th - 36);
      ctx.lineTo(castleX + off + 18, castleBaseY - th);
      ctx.closePath();
      ctx.fill();
    });
    // Glowing castle windows
    ctx.fillStyle = '#FEF08A';
    for (let w = -48; w <= 48; w += 24) {
      drawRRect(ctx, castleX + w - 4, castleBaseY - 52, 8, 14, 4);
      ctx.fill();
    }
  } else {
    // Glowing ringed planet visible outside panoramic space viewport
    const px = width * 0.72;
    const py = height * 0.31;
    const pr = Math.min(width, height) * 0.11;
    const pGrad = ctx.createRadialGradient(px - pr * 0.3, py - pr * 0.3, 4, px, py, pr);
    pGrad.addColorStop(0, '#38BDF8');
    pGrad.addColorStop(0.6, '#1D4ED8');
    pGrad.addColorStop(1, '#0F172A');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#BAE6FDAA';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(px, py, pr * 1.85, pr * 0.38, -0.25, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawSignBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  label: string,
  bgColor: string,
  borderColor: string,
  textColor: string,
  width: number,
): void {
  const fontSize = Math.max(12, Math.round(width * 0.022));
  ctx.save();
  ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif`;
  const tw = ctx.measureText(label).width;
  const bw = Math.min(width * 0.54, tw + 28);
  const bh = fontSize * 1.9;
  drawRRect(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 8);
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + 0.5, bw - 14);
  ctx.restore();
}

/**
 * Full-screen 4-layer procedural environment synthesizer for `background: "custom"`.
 * Returns rim-light & daylight metadata so foreground characters integrate naturally.
 */
export function drawDynamicCustomEnvironment(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  shot: BlueprintShotSpec;
  accent: string;
  metallic: string;
  globalSec: number;
  pxFar: number;
  pxMid: number;
  pxNear: number;
  cam25d?: {
    orbitParallaxX?: number;
    tiltParallaxY?: number;
    pitchDeg?: number;
    horizonShiftPx?: number;
    groundScaleY?: number;
  };
}): { rimColor: string; isDaylight: boolean; worldId: DynamicCustomWorldId } {
  const { ctx, width, height, shot, accent, metallic, globalSec, pxFar, pxMid, pxNear, cam25d } = params;
  const worldId = detectDynamicCustomWorld(shot);
  const horizonY = Math.max(
    height * 0.34,
    Math.min(height * 0.86, height * 0.72 + (cam25d?.horizonShiftPx ?? 0)),
  );
  const cx = width * 0.5;
  const overscanX = -width;
  const overscanW = width * 3;

  ctx.save();

  if (worldId === 'playground_stadium') {
    // 1. Bright stadium sky (overscanned horizontally for orbit360/pan safety)
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, '#0284C7');
    sky.addColorStop(0.55, '#38BDF8');
    sky.addColorStop(1, '#BAE6FD');
    ctx.fillStyle = sky;
    ctx.fillRect(overscanX, 0, overscanW, horizonY);

    // Soft feathered atmospheric cloud wisps (opacity <= 0.14)
    for (let c = 0; c < 3; c++) {
      const clx = computeWrappedParallaxOffsetPx(c * width * 0.36 + globalSec * 10 + pxFar, width + 220) + width + 110;
      const cly = height * (0.11 + c * 0.048);
      const cw = 78 + c * 14;
      const ch = 19 + c * 3;
      ctx.save();
      ctx.translate(clx, cly);
      ctx.scale(1, ch / cw);
      const cloudGrad = ctx.createRadialGradient(0, 0, cw * 0.1, 0, 0, cw);
      cloudGrad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
      cloudGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.06)');
      cloudGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = cloudGrad;
      ctx.beginPath();
      ctx.arc(0, 0, cw, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Far stadium floodlights & tiered stands + crowd silhouettes (seamlessly wrapped horizontally)
    drawWrappedParallaxBand(ctx, width, pxFar, () => {
      drawStadiumFloodlightsStamp(ctx, width, horizonY, globalSec);
      ctx.fillStyle = '#334155';
      ctx.fillRect(-2, horizonY - height * 0.17, width + 4, height * 0.17);
      ctx.fillStyle = '#475569';
      ctx.fillRect(-2, horizonY - height * 0.12, width + 4, height * 0.05);
      drawCrowdSilhouettesStamp(ctx, 10, width - 10, horizonY - height * 0.11, 20, '#0F172A', globalSec, 0.85);
      drawCrowdSilhouettesStamp(ctx, 16, width - 16, horizonY - height * 0.04, 18, '#1E293B', globalSec + 0.8, 0.95);
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(-2, horizonY - 22, width + 4, 22);
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(width * 0.12, horizonY - 18, width * 0.24, 12);
      ctx.fillStyle = '#10B981';
      ctx.fillRect(width * 0.64, horizonY - 18, width * 0.24, 12);
    });

    // 3. Mid-ground goalposts / sports net (wrapped)
    drawWrappedParallaxBand(ctx, width, pxMid, () => {
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 4;
      const goalW = width * 0.34;
      const goalH = height * 0.12;
      ctx.strokeRect(cx - goalW / 2, horizonY - goalH, goalW, goalH);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      for (let gx = cx - goalW / 2 + 16; gx < cx + goalW / 2; gx += 16) {
        ctx.beginPath();
        ctx.moveTo(gx, horizonY - goalH);
        ctx.lineTo(gx, horizonY);
        ctx.stroke();
      }
    });

    // 4. Striped emerald turf floor with crisp chalk perspective lines (overscanned)
    const turf = ctx.createLinearGradient(0, horizonY, 0, height);
    turf.addColorStop(0, '#22C55E');
    turf.addColorStop(0.5, '#16A34A');
    turf.addColorStop(1, '#14532D');
    ctx.fillStyle = turf;
    ctx.fillRect(overscanX, horizonY, overscanW, height - horizonY);

    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let s = 0; s < 5; s += 2) {
      const sy = horizonY + ((height - horizonY) / 5) * s;
      ctx.fillRect(overscanX, sy, overscanW, (height - horizonY) / 5);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(overscanX, horizonY + 8);
    ctx.lineTo(overscanX + overscanW, horizonY + 8);
    ctx.moveTo(cx + computeWrappedParallaxOffsetPx(pxNear * 0.3, width), horizonY + 8);
    ctx.lineTo(cx + computeWrappedParallaxOffsetPx(pxNear * 0.6, width), height);
    ctx.stroke();

    ctx.restore();
    return { rimColor: '#FEF9C3', isDaylight: true, worldId };
  }

  if (worldId === 'shopping_mall') {
    const wall = ctx.createLinearGradient(0, 0, 0, horizonY);
    wall.addColorStop(0, '#E0F2FE');
    wall.addColorStop(0.45, '#F8FAFC');
    wall.addColorStop(1, '#E2E8F0');
    ctx.fillStyle = wall;
    ctx.fillRect(overscanX, 0, overscanW, horizonY);

    drawWrappedParallaxBand(ctx, width, pxFar, () => {
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 3;
      for (let a = 0; a < 4; a++) {
        ctx.beginPath();
        ctx.arc(cx, height * 0.22 + a * 18, width * (0.48 - a * 0.05), Math.PI, Math.PI * 2);
        ctx.stroke();
      }
    });

    drawWrappedParallaxBand(ctx, width, pxMid, () => {
      const floorY1 = height * 0.42;
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(-2, floorY1, width + 4, 14);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.fillRect(-2, floorY1 - 24, width + 4, 24);
      [
        { x: width * 0.06, w: width * 0.26, col: '#F43F5E' },
        { x: width * 0.37, w: width * 0.26, col: '#3B82F6' },
        { x: width * 0.68, w: width * 0.26, col: '#F59E0B' },
      ].forEach((sf) => {
        drawRRect(ctx, sf.x, floorY1 - height * 0.16, sf.w, height * 0.14, 8);
        ctx.fillStyle = '#1E293B';
        ctx.fill();
        ctx.fillStyle = '#FEF3C744';
        ctx.fillRect(sf.x + 8, floorY1 - height * 0.12, sf.w - 16, height * 0.09);
        ctx.fillStyle = sf.col;
        ctx.fillRect(sf.x, floorY1 - height * 0.16, sf.w, 16);
      });
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(width * 0.22, horizonY);
      ctx.lineTo(width * 0.54, floorY1 + 10);
      ctx.stroke();
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(width * 0.22, horizonY - 18);
      ctx.lineTo(width * 0.54, floorY1 - 8);
      ctx.stroke();

      drawCrowdSilhouettesStamp(ctx, width * 0.08, width * 0.92, horizonY - 2, 10, '#64748B', globalSec, 0.9);
      drawSignBadge(ctx, cx, height * 0.25, 'CITY MALL', '#0F172A', '#F59E0B', '#FEF3C7', width);
    });

    const floor = ctx.createLinearGradient(0, horizonY, 0, height);
    floor.addColorStop(0, '#F1F5F9');
    floor.addColorStop(1, '#94A3B8');
    ctx.fillStyle = floor;
    ctx.fillRect(overscanX, horizonY, overscanW, height - horizonY);
    ctx.strokeStyle = 'rgba(100,116,139,0.28)';
    ctx.lineWidth = 1.4;
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * width * 0.14, horizonY);
      ctx.lineTo(cx + i * width * 0.3, height);
      ctx.stroke();
    }

    ctx.restore();
    return { rimColor: '#FFFFFF', isDaylight: true, worldId };
  }

  if (worldId === 'gym_fitness') {
    const wall = ctx.createLinearGradient(0, 0, 0, horizonY);
    wall.addColorStop(0, '#1E293B');
    wall.addColorStop(0.6, '#334155');
    wall.addColorStop(1, '#1E293B');
    ctx.fillStyle = wall;
    ctx.fillRect(overscanX, 0, overscanW, horizonY);

    drawWrappedParallaxBand(ctx, width, pxFar, () => {
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(width * 0.14, height * 0.12, width * 0.28, 6);
      ctx.fillRect(width * 0.58, height * 0.12, width * 0.28, 6);
    });

    drawWrappedParallaxBand(ctx, width, pxMid, () => {
      drawRRect(ctx, width * 0.08, height * 0.24, width * 0.84, height * 0.32, 10);
      const mirrorG = ctx.createLinearGradient(0, height * 0.24, width, height * 0.56);
      mirrorG.addColorStop(0, '#475569');
      mirrorG.addColorStop(0.4, '#64748B');
      mirrorG.addColorStop(0.52, '#94A3B8');
      mirrorG.addColorStop(1, '#334155');
      ctx.fillStyle = mirrorG;
      ctx.fill();
      ctx.strokeStyle = '#F97316';
      ctx.lineWidth = 3;
      ctx.stroke();

      const rx = width * 0.14;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(rx, horizonY);
      ctx.lineTo(rx, horizonY - height * 0.24);
      ctx.moveTo(rx + width * 0.18, horizonY);
      ctx.lineTo(rx + width * 0.18, horizonY - height * 0.24);
      ctx.moveTo(rx - 14, horizonY - height * 0.18);
      ctx.lineTo(rx + width * 0.18 + 14, horizonY - height * 0.18);
      ctx.stroke();
      ctx.fillStyle = '#F97316';
      ctx.fillRect(rx - 18, horizonY - height * 0.21, 9, 34);
      ctx.fillRect(rx + width * 0.18 + 9, horizonY - height * 0.21, 9, 34);

      const dx = width * 0.66;
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(dx, horizonY - 38, width * 0.24, 38);
      for (let d = 0; d < 4; d++) {
        const dbx = dx + 14 + d * ((width * 0.24 - 28) / 3);
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(dbx - 9, horizonY - 46, 18, 5);
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(dbx - 12, horizonY - 52, 5, 16);
        ctx.fillRect(dbx + 7, horizonY - 52, 5, 16);
      }
      drawSignBadge(ctx, cx, height * 0.2, 'FITNESS GYM', '#0F172A', '#F97316', '#FED7AA', width);
    });

    const floor = ctx.createLinearGradient(0, horizonY, 0, height);
    floor.addColorStop(0, '#1E293B');
    floor.addColorStop(1, '#090D16');
    ctx.fillStyle = floor;
    ctx.fillRect(overscanX, horizonY, overscanW, height - horizonY);
    ctx.strokeStyle = '#F9731666';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(overscanX, horizonY + 12);
    ctx.lineTo(overscanX + overscanW, horizonY + 12);
    ctx.stroke();

    ctx.restore();
    return { rimColor: '#FB923C', isDaylight: false, worldId };
  }

  if (worldId === 'game_parlor') {
    const wall = ctx.createLinearGradient(0, 0, 0, horizonY);
    wall.addColorStop(0, '#0F0728');
    wall.addColorStop(0.55, '#1E1148');
    wall.addColorStop(1, '#2D165E');
    ctx.fillStyle = wall;
    ctx.fillRect(overscanX, 0, overscanW, horizonY);

    ctx.strokeStyle = '#EC4899';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(overscanX, height * 0.14);
    ctx.lineTo(overscanX + overscanW, height * 0.14);
    ctx.stroke();
    ctx.strokeStyle = '#22D3EE';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(overscanX, height * 0.17);
    ctx.lineTo(overscanX + overscanW, height * 0.17);
    ctx.stroke();

    drawWrappedParallaxBand(ctx, width, pxMid, () => {
      const cabColors = ['#22D3EE', '#EC4899', '#A855F7', '#FACC15'];
      for (let i = 0; i < 4; i++) {
        const cw = width * 0.19;
        const ch = height * 0.28;
        const cxCab = width * 0.06 + i * (width * 0.23);
        const cyCab = horizonY - ch;
        drawRRect(ctx, cxCab, cyCab, cw, ch, 8);
        ctx.fillStyle = '#0F172A';
        ctx.fill();
        ctx.strokeStyle = cabColors[i];
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.fillStyle = cabColors[i];
        ctx.fillRect(cxCab + 6, cyCab + 8, cw - 12, 16);
        const scrGlow = 0.65 + 0.35 * Math.sin(globalSec * 3.5 + i * 1.4);
        ctx.fillStyle = `rgba(56, 189, 248, ${(0.45 * scrGlow).toFixed(2)})`;
        ctx.fillRect(cxCab + 8, cyCab + 32, cw - 16, ch * 0.34);
        ctx.fillStyle = '#F43F5E';
        ctx.beginPath();
        ctx.arc(cxCab + cw * 0.35, cyCab + ch * 0.72, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      drawSignBadge(ctx, cx, height * 0.24, 'GAME ZONE', '#1E1B4B', '#22D3EE', '#67E8F9', width);
    });

    const floor = ctx.createLinearGradient(0, horizonY, 0, height);
    floor.addColorStop(0, '#1E1148');
    floor.addColorStop(1, '#090418');
    ctx.fillStyle = floor;
    ctx.fillRect(overscanX, horizonY, overscanW, height - horizonY);
    ctx.strokeStyle = '#EC489955';
    ctx.lineWidth = 1.6;
    for (let i = -9; i <= 9; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * width * 0.1, horizonY);
      ctx.lineTo(cx + i * width * 0.26, height);
      ctx.stroke();
    }
    ctx.restore();
    return { rimColor: '#22D3EE', isDaylight: false, worldId };
  }

  if (worldId === 'city_street') {
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, '#2563EB');
    sky.addColorStop(0.55, '#60A5FA');
    sky.addColorStop(1, '#FDE68A');
    ctx.fillStyle = sky;
    ctx.fillRect(overscanX, 0, overscanW, horizonY);

    drawWrappedParallaxBand(ctx, width, pxFar, () => {
      const bCols = ['#334155', '#475569', '#1E293B', '#3B516E'];
      for (let i = 0; i < 8; i++) {
        const bw = width * 0.125;
        const bh = height * (0.22 + ((i * 19 + 5) % 24) / 100);
        const bx = i * bw;
        ctx.fillStyle = bCols[i % bCols.length];
        ctx.fillRect(bx, horizonY - bh, bw - 2, bh);
        ctx.fillStyle = '#FEF08A88';
        for (let wy = horizonY - bh + 12; wy < horizonY - 24; wy += 16) {
          ctx.fillRect(bx + 8, wy, bw - 18, 6);
        }
      }
    });

    drawWrappedParallaxBand(ctx, width, pxMid, () => {
      [width * 0.16, width * 0.84].forEach((lx) => {
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(lx, horizonY);
        ctx.lineTo(lx, horizonY - height * 0.24);
        ctx.lineTo(lx + (lx < cx ? 24 : -24), horizonY - height * 0.24);
        ctx.stroke();
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(lx + (lx < cx ? 24 : -24), horizonY - height * 0.23, 6, 0, Math.PI * 2);
        ctx.fill();
      });
    });

    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(overscanX, horizonY, overscanW, 24);
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(overscanX, horizonY + 24, overscanW, height - horizonY - 24);
    drawWrappedParallaxBand(ctx, width, pxNear, () => {
      ctx.fillStyle = '#FACC15';
      for (let d = 0; d < 5; d++) {
        ctx.fillRect(d * (width / 5) + 14, horizonY + (height - horizonY) * 0.45, width * 0.1, 6);
      }
    });

    ctx.restore();
    return { rimColor: '#FEF3C7', isDaylight: true, worldId };
  }

  if (worldId === 'shop_market') {
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, '#0284C7');
    sky.addColorStop(0.6, '#7DD3FC');
    sky.addColorStop(1, '#FEF3C7');
    ctx.fillStyle = sky;
    ctx.fillRect(overscanX, 0, overscanW, horizonY);

    drawWrappedParallaxBand(ctx, width, pxFar, () => {
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, height * 0.22);
      ctx.quadraticCurveTo(cx, height * 0.3, width, height * 0.22);
      ctx.stroke();
      const flagCols = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6'];
      for (let f = 1; f <= 9; f++) {
        const t = f / 10;
        const fx = width * t;
        const fy = height * 0.22 + 4 * t * (1 - t) * (height * 0.08);
        ctx.fillStyle = flagCols[f % flagCols.length];
        ctx.beginPath();
        ctx.moveTo(fx - 8, fy);
        ctx.lineTo(fx + 8, fy);
        ctx.lineTo(fx, fy + 16);
        ctx.closePath();
        ctx.fill();
      }
    });

    drawMarketStallsStamp(ctx, width, height, horizonY, pxMid);

    const floor = ctx.createLinearGradient(0, horizonY, 0, height);
    floor.addColorStop(0, '#D6C3A5');
    floor.addColorStop(1, '#786147');
    ctx.fillStyle = floor;
    ctx.fillRect(overscanX, horizonY, overscanW, height - horizonY);

    ctx.restore();
    return { rimColor: '#FEF08A', isDaylight: true, worldId };
  }

  if (worldId === 'police_station') {
    const wall = ctx.createLinearGradient(0, 0, 0, horizonY);
    wall.addColorStop(0, '#E2E8F0');
    wall.addColorStop(0.65, '#CBD5E1');
    wall.addColorStop(1, '#94A3B8');
    ctx.fillStyle = wall;
    ctx.fillRect(overscanX, 0, overscanW, horizonY);

    ctx.fillStyle = '#1E3A8A';
    ctx.fillRect(overscanX, height * 0.5, overscanW, horizonY - height * 0.5);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(overscanX, height * 0.495, overscanW, 6);

    drawWrappedParallaxBand(ctx, width, pxMid, () => {
      drawRRect(ctx, width * 0.07, height * 0.26, width * 0.26, height * 0.18, 6);
      ctx.fillStyle = '#92400E';
      ctx.fill();
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(width * 0.09, height * 0.28, width * 0.09, height * 0.07);
      ctx.fillRect(width * 0.2, height * 0.29, width * 0.1, height * 0.08);

      const bx = width * 0.8;
      const by = height * 0.34;
      ctx.fillStyle = '#1D4ED8';
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(bx, by - 26);
      ctx.lineTo(bx + 22, by - 14);
      ctx.lineTo(bx + 18, by + 12);
      ctx.lineTo(bx, by + 26);
      ctx.lineTo(bx - 18, by + 12);
      ctx.lineTo(bx - 22, by - 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const redOn = Math.sin(globalSec * 5) > 0;
      drawSignBadge(ctx, cx, height * 0.21, 'POLICE STATION', '#1E3A8A', redOn ? '#EF4444' : '#38BDF8', '#FFFFFF', width);
    });

    const floor = ctx.createLinearGradient(0, horizonY, 0, height);
    floor.addColorStop(0, '#64748B');
    floor.addColorStop(1, '#334155');
    ctx.fillStyle = floor;
    ctx.fillRect(overscanX, horizonY, overscanW, height - horizonY);

    ctx.restore();
    return { rimColor: '#BAE6FD', isDaylight: true, worldId };
  }

  if (worldId === 'hospital_clinic') {
    const wall = ctx.createLinearGradient(0, 0, 0, horizonY);
    wall.addColorStop(0, '#F0FDFA');
    wall.addColorStop(0.6, '#CCFBF1');
    wall.addColorStop(1, '#99F6E4');
    ctx.fillStyle = wall;
    ctx.fillRect(overscanX, 0, overscanW, horizonY);

    drawWrappedParallaxBand(ctx, width, pxMid, () => {
      const mx = width * 0.18;
      const my = height * 0.32;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(mx, my, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0D9488';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(mx - 6, my - 18, 12, 36);
      ctx.fillRect(mx - 18, my - 6, 36, 12);

      const ex = width * 0.66;
      const ey = height * 0.28;
      const ew = width * 0.25;
      const eh = height * 0.14;
      drawRRect(ctx, ex, ey, ew, eh, 8);
      ctx.fillStyle = '#0F172A';
      ctx.fill();
      ctx.strokeStyle = '#14B8A6';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = '#22C55E';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(ex + 8, ey + eh * 0.55);
      ctx.lineTo(ex + ew * 0.35, ey + eh * 0.55);
      ctx.lineTo(ex + ew * 0.45, ey + eh * 0.2);
      ctx.lineTo(ex + ew * 0.55, ey + eh * 0.82);
      ctx.lineTo(ex + ew * 0.65, ey + eh * 0.55);
      ctx.lineTo(ex + ew - 8, ey + eh * 0.55);
      ctx.stroke();

      drawSignBadge(ctx, cx, height * 0.2, 'HOSPITAL', '#FFFFFF', '#0D9488', '#0F766E', width);
    });

    const floor = ctx.createLinearGradient(0, horizonY, 0, height);
    floor.addColorStop(0, '#E2E8F0');
    floor.addColorStop(1, '#94A3B8');
    ctx.fillStyle = floor;
    ctx.fillRect(overscanX, horizonY, overscanW, height - horizonY);

    ctx.restore();
    return { rimColor: '#FFFFFF', isDaylight: true, worldId };
  }

  if (worldId === 'railway_station') {
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, '#1E3A8A');
    sky.addColorStop(0.55, '#60A5FA');
    sky.addColorStop(1, '#FEF3C7');
    ctx.fillStyle = sky;
    ctx.fillRect(overscanX, 0, overscanW, horizonY);

    drawWrappedParallaxBand(ctx, width, pxFar, () => {
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(0, height * 0.18);
      ctx.quadraticCurveTo(cx, height * 0.08, width, height * 0.18);
      ctx.lineTo(width, height * 0.23);
      ctx.quadraticCurveTo(cx, height * 0.14, 0, height * 0.23);
      ctx.closePath();
      ctx.fill();
    });

    drawTrainPlatformStamp(ctx, width, height, horizonY, pxMid);

    drawWrappedParallaxBand(ctx, width, pxMid, () => {
      drawSignBadge(ctx, cx, height * 0.24, 'PLATFORM 1', '#FACC15', '#0F172A', '#0F172A', width);
    });

    const floor = ctx.createLinearGradient(0, horizonY, 0, height);
    floor.addColorStop(0, '#94A3B8');
    floor.addColorStop(1, '#475569');
    ctx.fillStyle = floor;
    ctx.fillRect(overscanX, horizonY, overscanW, height - horizonY);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(overscanX, horizonY + 8, overscanW, 8);

    ctx.restore();
    return { rimColor: '#FEF08A', isDaylight: true, worldId };
  }

  if (worldId === 'village_rural') {
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, '#0EA5E9');
    sky.addColorStop(0.55, '#7DD3FC');
    sky.addColorStop(1, '#FEF3C7');
    ctx.fillStyle = sky;
    ctx.fillRect(overscanX, 0, overscanW, horizonY);

    drawWrappedParallaxBand(ctx, width, pxFar, () => {
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(width * 0.78, height * 0.22, Math.min(width, height) * 0.07, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#4ADE80';
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.quadraticCurveTo(width * 0.35, horizonY - 56, width * 0.7, horizonY - 22);
      ctx.quadraticCurveTo(width * 0.88, horizonY - 36, width, horizonY);
      ctx.closePath();
      ctx.fill();
    });

    drawWrappedParallaxBand(ctx, width, pxMid, () => {
      const hx = width * 0.1;
      const hw = width * 0.26;
      const hh = height * 0.14;
      ctx.fillStyle = '#E7D5B8';
      ctx.fillRect(hx, horizonY - hh, hw, hh);
      ctx.fillStyle = '#B45309';
      ctx.beginPath();
      ctx.moveTo(hx - 14, horizonY - hh + 4);
      ctx.lineTo(hx + hw / 2, horizonY - hh - 38);
      ctx.lineTo(hx + hw + 14, horizonY - hh + 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#78350F';
      drawRRect(ctx, hx + hw * 0.38, horizonY - hh * 0.56, hw * 0.24, hh * 0.56, 4);
      ctx.fill();

      const tx = width * 0.82;
      ctx.fillStyle = '#78350F';
      ctx.fillRect(tx - 10, horizonY - 82, 20, 82);
      ctx.fillStyle = '#15803D';
      ctx.beginPath();
      ctx.arc(tx, horizonY - 96, 44, 0, Math.PI * 2);
      ctx.arc(tx - 32, horizonY - 78, 30, 0, Math.PI * 2);
      ctx.arc(tx + 32, horizonY - 78, 30, 0, Math.PI * 2);
      ctx.fill();
    });

    const floor = ctx.createLinearGradient(0, horizonY, 0, height);
    floor.addColorStop(0, '#65A30D');
    floor.addColorStop(1, '#3F6212');
    ctx.fillStyle = floor;
    ctx.fillRect(overscanX, horizonY, overscanW, height - horizonY);
    ctx.fillStyle = '#C29B6B';
    ctx.beginPath();
    ctx.moveTo(cx - width * 0.14, horizonY);
    ctx.lineTo(cx + width * 0.14, horizonY);
    ctx.lineTo(cx + width * 0.36, height);
    ctx.lineTo(cx - width * 0.36, height);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
    return { rimColor: '#FEF08A', isDaylight: true, worldId };
  }

  if (worldId === 'courtroom') {
    const wall = ctx.createLinearGradient(0, 0, 0, horizonY);
    wall.addColorStop(0, '#3B1E14');
    wall.addColorStop(0.5, '#5C2F1E');
    wall.addColorStop(1, '#3B1E14');
    ctx.fillStyle = wall;
    ctx.fillRect(overscanX, 0, overscanW, horizonY);

    drawWrappedParallaxBand(ctx, width, pxMid, () => {
      [width * 0.1, width * 0.9].forEach((colX) => {
        ctx.fillStyle = '#78350F';
        ctx.fillRect(colX - 18, height * 0.12, 36, horizonY - height * 0.12);
        ctx.strokeStyle = '#F59E0B66';
        ctx.lineWidth = 2;
        ctx.strokeRect(colX - 18, height * 0.12, 36, horizonY - height * 0.12);
      });
      drawRRect(ctx, width * 0.24, horizonY - height * 0.18, width * 0.52, height * 0.18, 6);
      ctx.fillStyle = '#451A03';
      ctx.fill();
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      drawSignBadge(ctx, cx, height * 0.24, 'COURT OF LAW', '#451A03', '#F59E0B', '#FEF3C7', width);
    });

    const floor = ctx.createLinearGradient(0, horizonY, 0, height);
    floor.addColorStop(0, '#57361E');
    floor.addColorStop(1, '#261409');
    ctx.fillStyle = floor;
    ctx.fillRect(overscanX, horizonY, overscanW, height - horizonY);

    ctx.restore();
    return { rimColor: '#FDE68A', isDaylight: false, worldId };
  }

  if (worldId === 'fantasy_kingdom') {
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, '#1E1B4B');
    sky.addColorStop(0.5, '#4C1D95');
    sky.addColorStop(1, '#9D174D');
    ctx.fillStyle = sky;
    ctx.fillRect(overscanX, 0, overscanW, horizonY);

    drawWrappedParallaxBand(ctx, width, pxFar, () => {
      drawSpaceFantasyStamp(ctx, width, height, horizonY, globalSec, 'fantasy');
    });

    const floor = ctx.createLinearGradient(0, horizonY, 0, height);
    floor.addColorStop(0, '#312E81');
    floor.addColorStop(1, '#0F172A');
    ctx.fillStyle = floor;
    ctx.fillRect(overscanX, horizonY, overscanW, height - horizonY);

    ctx.restore();
    return { rimColor: '#F472B6', isDaylight: false, worldId };
  }

  if (worldId === 'space_station') {
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, '#020617');
    sky.addColorStop(0.6, '#0F172A');
    sky.addColorStop(1, '#1E293B');
    ctx.fillStyle = sky;
    ctx.fillRect(overscanX, 0, overscanW, horizonY);

    drawWrappedParallaxBand(ctx, width, pxFar, () => {
      ctx.fillStyle = '#FFFFFF';
      for (let i = 0; i < 36; i++) {
        ctx.beginPath();
        ctx.arc(((i * 97) % 100) * (width / 100), ((i * 53) % 62) * (height / 100), i % 5 === 0 ? 2.2 : 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
      drawSpaceFantasyStamp(ctx, width, height, horizonY, globalSec, 'space');
    });

    drawWrappedParallaxBand(ctx, width, pxMid, () => {
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, height * 0.16);
      ctx.lineTo(width, height * 0.16);
      ctx.moveTo(width * 0.18, height * 0.16);
      ctx.lineTo(width * 0.12, horizonY);
      ctx.moveTo(width * 0.82, height * 0.16);
      ctx.lineTo(width * 0.88, horizonY);
      ctx.stroke();
    });

    const floor = ctx.createLinearGradient(0, horizonY, 0, height);
    floor.addColorStop(0, '#1E293B');
    floor.addColorStop(1, '#090D16');
    ctx.fillStyle = floor;
    ctx.fillRect(overscanX, horizonY, overscanW, height - horizonY);

    ctx.restore();
    return { rimColor: '#38BDF8', isDaylight: false, worldId };
  }

  if (worldId === 'cafe_kitchen') {
    const wall = ctx.createLinearGradient(0, 0, 0, horizonY);
    wall.addColorStop(0, '#FEF3C7');
    wall.addColorStop(0.6, '#FDE68A');
    wall.addColorStop(1, '#F59E0B66');
    ctx.fillStyle = wall;
    ctx.fillRect(overscanX, 0, overscanW, horizonY);

    ctx.fillStyle = '#78350F';
    ctx.fillRect(overscanX, horizonY - 46, overscanW, 46);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(overscanX, horizonY - 52, overscanW, 8);

    drawWrappedParallaxBand(ctx, width, pxMid, () => {
      [width * 0.26, width * 0.74].forEach((px) => {
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, height * 0.22);
        ctx.stroke();
        ctx.fillStyle = '#B45309';
        ctx.beginPath();
        ctx.arc(px, height * 0.24, 18, Math.PI, Math.PI * 2);
        ctx.fill();
      });
      drawRRect(ctx, width * 0.32, height * 0.22, width * 0.36, height * 0.18, 8);
      ctx.fillStyle = '#1E293B';
      ctx.fill();
      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = 4;
      ctx.stroke();
    });

    const floor = ctx.createLinearGradient(0, horizonY, 0, height);
    floor.addColorStop(0, '#92400E');
    floor.addColorStop(1, '#451A03');
    ctx.fillStyle = floor;
    ctx.fillRect(overscanX, horizonY, overscanW, height - horizonY);

    ctx.restore();
    return { rimColor: '#FEF9C3', isDaylight: true, worldId };
  }

  // Generic open custom stage (overscanned sky + architectural floor so orbit360/pan never reveals blank edge)
  const bgShapeCount = shot.backgroundShapes?.length ?? 0;
  const hasCustomShapes = bgShapeCount > 0;
  const hasRichFullCanvasShapes = bgShapeCount >= 16;

  if (hasRichFullCanvasShapes) {
    const cleanGrad = ctx.createLinearGradient(0, 0, 0, height);
    cleanGrad.addColorStop(0, shot.canvasBaseColor || '#0F172A');
    cleanGrad.addColorStop(1, '#1E293B');
    ctx.fillStyle = cleanGrad;
    ctx.fillRect(overscanX, 0, overscanW, height);
    ctx.restore();
    return { rimColor: metallic || '#F8FAFC', isDaylight: false, worldId };
  }

  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, hasCustomShapes ? '#0F172A' : '#1E3A5F');
  sky.addColorStop(0.58, hasCustomShapes ? '#1E293B' : '#3B82F6');
  sky.addColorStop(1, hasCustomShapes ? '#334155' : '#93C5FD');
  ctx.fillStyle = sky;
  ctx.fillRect(overscanX, 0, overscanW, horizonY);

  const glow = ctx.createRadialGradient(cx, height * 0.36, 10, cx, height * 0.36, Math.max(width, height) * 0.48);
  glow.addColorStop(0, withAlpha(accent, 0.157));
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(overscanX, 0, overscanW, horizonY);

  const floor = ctx.createLinearGradient(0, horizonY, 0, height);
  floor.addColorStop(0, hasCustomShapes ? '#1E293B' : '#334155');
  floor.addColorStop(1, '#0F172A');
  ctx.fillStyle = floor;
  ctx.fillRect(overscanX, horizonY, overscanW, height - horizonY);

  ctx.strokeStyle = withAlpha(metallic, 0x44 / 255);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(overscanX, horizonY);
  ctx.lineTo(overscanX + overscanW, horizonY);
  ctx.stroke();

  ctx.restore();
  return { rimColor: metallic || '#F8FAFC', isDaylight: !hasCustomShapes, worldId };
}
