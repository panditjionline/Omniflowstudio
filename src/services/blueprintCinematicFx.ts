/**
 * OmniFlow Blueprint Cinematic FX Module
 *
 * Pure, zero-allocation 60 FPS helpers for:
 *  1. Cinematic Shot Framing & Camera Angles (`cameraAngle`, `cameraZoom`, `focusTarget`)
 *  2. Dynamic Shot Lighting & Atmosphere Mood (`lightingMood`)
 *  3. Deterministic Ambient & Storytelling Effects (`ambientEffect`)
 *
 * Strictly mobile-safe: zero `ctx.filter`, zero offscreen canvas allocations,
 * zero mutable particle arrays (frame-exact during timeline seek & MP4 export).
 */

import {
  computeIndicVerticalMetrics,
  drawCrispTextWithStroke,
  resolveTextStrokeSpec,
} from './indicTextMetrics';
import {
  BlueprintAddonCameraShake,
  runAddonSafe,
} from './addons/addonRegistry';
import {
  BlueprintEasingOptions,
  evaluateCustomEasing,
} from './addons/universalKeyframeAddon';
import {
  computeCameraShakeOffset,
  drawExtendedParticleEmitter,
  hasExtendedParticleEmitterAddon,
} from './addons/weatherLensGradeAddon';
import {
  CameraHandheldSpec,
  computeHandheldSwayOffset,
  evaluateCameraRackFocus,
  evaluateCameraSegmentEasing,
  hasCameraRigAddon,
} from './addons/cameraRigAddon';
import {
  BlueprintDecodedImage,
  getCachedBlueprintImage,
  getDecodedImageDimensions,
  getOrRequestBlueprintImage,
  notifyBlueprintImageLoaded,
  preloadBlueprintImageUrl,
  resolveBlueprintMediaRefAlias,
  subscribeBlueprintImageLoads,
} from './blueprintImageCache';
import {
  drawSpriteSheetFrame,
  resolveSpriteSheetFrame,
} from './spriteAndRoadRenderer';
import {
  deriveVolumetricThreeStopPalette,
  shadeHexColor,
} from './parametricSynthesisEngine';
import {
  BlueprintAmbientEffect,
  BlueprintAssetLibrary,
  BlueprintBlendMode,
  BlueprintCameraAngle,
  BlueprintConnectorStyle,
  BlueprintCustomLayerSpec,
  BlueprintCustomShape,
  BlueprintDepthPreset,
  BlueprintFocusTarget,
  BlueprintLightingMood,
  BlueprintMotionEasing,
  BlueprintParticleEmitterSpec,
  BlueprintPhysicsConfig,
  BlueprintShapeGradient,
  BlueprintShotCustomOverride,
  BlueprintShotSpec,
  NormalizedStoryboardDoc,
} from './mp4DirectorService';

const loadedBlueprintCustomFonts = new Set<string>();
const registeredAssetFontKeys = new Set<string>();

/**
 * Ensures an arbitrary Google/custom font family referenced in shapes or layers is requested once.
 */
export function ensureBlueprintFontLoaded(rawFamily?: string): string | null {
  if (!rawFamily || typeof rawFamily !== 'string') return null;
  const clean = rawFamily.trim().replace(/[^a-zA-Z0-9\s-]/g, '').slice(0, 48);
  if (!clean) return null;
  const key = clean.toLowerCase();
  const builtIn = new Set([
    'sans-serif',
    'serif',
    'monospace',
    'noto sans devanagari',
    'plus jakarta sans',
    'inter',
    'arial',
    'georgia',
    'helvetica',
  ]);
  if (!builtIn.has(key) && !loadedBlueprintCustomFonts.has(key) && typeof document !== 'undefined') {
    loadedBlueprintCustomFonts.add(key);
    try {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(clean).replace(/%20/g, '+')}:wght@400;600;700;800&display=swap`;
      document.head.appendChild(link);
      if (document.fonts?.ready) {
        void document.fonts.ready.then(() => {
          notifyBlueprintImageLoaded();
        });
      }
    } catch {
      // ignore in headless/restricted contexts
    }
  }
  return clean;
}

/**
 * Registers root `assetLibrary.fonts` entries via `FontFace` / `document.fonts.add` (for font files/data URIs)
 * or Google Fonts stylesheet fallback, and awaits their readiness cleanly.
 */
export async function registerBlueprintAssetFonts(
  fonts?: BlueprintAssetLibrary['fonts'],
): Promise<string[]> {
  if (!fonts || typeof fonts !== 'object') return [];
  const families: string[] = [];
  const loadPromises: Promise<unknown>[] = [];

  for (const [aliasKey, entry] of Object.entries(fonts)) {
    const familyRaw = typeof entry === 'string' ? (entry.startsWith('http') || entry.startsWith('data:') ? aliasKey : entry) : entry?.family || aliasKey;
    const urlRaw =
      typeof entry === 'string'
        ? entry.startsWith('http') || entry.startsWith('data:')
          ? entry
          : undefined
        : entry?.url;
    const family = familyRaw.trim().replace(/[^a-zA-Z0-9\s-]/g, '').slice(0, 48);
    if (!family) continue;
    families.push(family);

    const regKey = `${family.toLowerCase()}|${urlRaw || ''}`;
    if (registeredAssetFontKeys.has(regKey)) continue;
    registeredAssetFontKeys.add(regKey);

    if (typeof document === 'undefined') continue;

    if (urlRaw && typeof FontFace !== 'undefined' && 'fonts' in document) {
      const isCssUrl = /fonts\.googleapis\.com\/css/i.test(urlRaw) || /\.css(\?|$)/i.test(urlRaw);
      if (isCssUrl) {
        try {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = urlRaw;
          document.head.appendChild(link);
          loadPromises.push(document.fonts.load(`700 36px "${family}"`).catch(() => null));
        } catch {
          // ignore
        }
      } else {
        try {
          const face = new FontFace(family, `url("${urlRaw.replace(/"/g, '\\"')}")`);
          const p = face
            .load()
            .then((loaded) => {
              document.fonts.add(loaded);
              notifyBlueprintImageLoaded();
            })
            .catch(() => null);
          loadPromises.push(p);
        } catch {
          // ignore invalid FontFace url
        }
      }
    } else {
      ensureBlueprintFontLoaded(family);
      if ('fonts' in document) {
        loadPromises.push(document.fonts.load(`700 36px "${family}"`).catch(() => null));
      }
    }
  }

  if (loadPromises.length > 0) {
    await Promise.allSettled(loadPromises);
  }
  return families;
}

/**
 * Collects all unique custom `fontFamily` names referenced across `assetLibrary.fonts`,
 * `backgroundShapes`, `layers`, characters, and props in a storyboard for pre-Frame-0 font priming.
 */
export function collectBlueprintFontFamilies(storyboard?: NormalizedStoryboardDoc | null): string[] {
  if (!storyboard) return [];
  const out = new Set<string>();
  const addFam = (raw?: string) => {
    if (!raw || typeof raw !== 'string') return;
    const clean = raw.trim().replace(/[^a-zA-Z0-9\s-]/g, '').slice(0, 48);
    if (clean) out.add(clean);
  };
  const scanShapes = (shapes?: BlueprintCustomShape[], depth = 0) => {
    if (!Array.isArray(shapes) || depth > 4) return;
    for (const sh of shapes) {
      if (!sh) continue;
      addFam(sh.fontFamily);
      if (Array.isArray(sh.clipChildren) && sh.clipChildren.length > 0) {
        scanShapes(sh.clipChildren, depth + 1);
      }
    }
  };
  if (storyboard.assetLibrary?.fonts) {
    for (const [k, v] of Object.entries(storyboard.assetLibrary.fonts)) {
      if (typeof v === 'string') {
        addFam(v.startsWith('http') || v.startsWith('data:') ? k : v);
      } else if (v && typeof v === 'object') {
        addFam(v.family || k);
      }
    }
  }
  for (const scene of storyboard.scenes || []) {
    const bp = scene.customAnim?.blueprintShot;
    if (!bp) continue;
    scanShapes(bp.backgroundShapes);
    for (const ly of bp.layers || []) {
      scanShapes(ly.shapes);
    }
    for (const ch of bp.characters || []) {
      scanShapes(ch.customShapes);
    }
    for (const pr of bp.props || []) {
      scanShapes(pr.customShapes);
    }
  }
  return Array.from(out);
}

// Reusable pooled offscreen scratch canvas for mobile-safe DoF blur (ZERO per-frame allocation, ZERO ctx.filter!)
let pooledDofBlurCanvas: HTMLCanvasElement | null = null;
let pooledDofBlurCtx: CanvasRenderingContext2D | null = null;

/**
 * Mobile-safe Depth-of-Field blur using a single pooled downscaled offscreen bilinear pass (~0.35x).
 * Avoids `ctx.filter = "blur(...)"` which drops frames or fails on iOS Safari / mobile WebViews.
 */
export function renderWithMobileSafeBlur(
  targetCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  blurPx: number,
  drawContent: (ctx: CanvasRenderingContext2D) => void,
): void {
  if (blurPx <= 0.45 || typeof document === 'undefined' || width <= 8 || height <= 8) {
    drawContent(targetCtx);
    return;
  }
  const downScale = clamp(1 / (1 + blurPx * 0.45), 0.20, 0.55);
  const sw = Math.max(32, Math.round(width * downScale));
  const sh = Math.max(32, Math.round(height * downScale));
  if (!pooledDofBlurCanvas) {
    pooledDofBlurCanvas = document.createElement('canvas');
    pooledDofBlurCtx = pooledDofBlurCanvas.getContext('2d');
  }
  if (!pooledDofBlurCanvas || !pooledDofBlurCtx) {
    drawContent(targetCtx);
    return;
  }
  if (pooledDofBlurCanvas.width !== sw || pooledDofBlurCanvas.height !== sh) {
    pooledDofBlurCanvas.width = sw;
    pooledDofBlurCanvas.height = sh;
  }
  const sCtx = pooledDofBlurCtx;
  sCtx.save();
  sCtx.setTransform(1, 0, 0, 1, 0, 0);
  sCtx.clearRect(0, 0, sw, sh);
  sCtx.scale(sw / width, sh / height);
  drawContent(sCtx);
  sCtx.restore();

  targetCtx.save();
  targetCtx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in targetCtx) {
    targetCtx.imageSmoothingQuality = 'high';
  }
  targetCtx.drawImage(pooledDofBlurCanvas, 0, 0, sw, sh, 0, 0, width, height);
  targetCtx.restore();
}

export interface StaticBgBakeCameraState {
  stageScale: number;
  bgScale: number;
  offsetX: number;
  offsetY: number;
  orbitDeg: number;
  pitchDeg: number;
  rotationRad: number;
  dofBlurPx: number;
}

interface StaticBgBakeMeta<TMeta> {
  key: string;
  width: number;
  height: number;
  cam: StaticBgBakeCameraState;
  meta: TMeta;
}

let pooledStaticBgBakeCanvas: HTMLCanvasElement | null = null;
let pooledStaticBgBakeCtx: CanvasRenderingContext2D | null = null;
let lastStaticBgBakeMeta: StaticBgBakeMeta<unknown> | null = null;

let pooledStaticShapesBakeCanvas: HTMLCanvasElement | null = null;
let pooledStaticShapesBakeCtx: CanvasRenderingContext2D | null = null;
let lastStaticShapesBakeMeta: { key: string; width: number; height: number } | null = null;

/**
 * Releases the pooled static background + DoF offscreen bake canvas
 * (called on blueprint import and after MP4 export to free GPU backing store).
 */
export function clearStaticBackgroundBakeCache(): void {
  lastStaticBgBakeMeta = null;
  lastStaticShapesBakeMeta = null;
  if (pooledStaticBgBakeCanvas) {
    try {
      pooledStaticBgBakeCanvas.width = 0;
      pooledStaticBgBakeCanvas.height = 0;
    } catch {
      // ignore detached canvas errors
    }
    pooledStaticBgBakeCanvas = null;
    pooledStaticBgBakeCtx = null;
  }
  if (pooledStaticShapesBakeCanvas) {
    try {
      pooledStaticShapesBakeCanvas.width = 0;
      pooledStaticShapesBakeCanvas.height = 0;
    } catch {
      // ignore detached canvas errors
    }
    pooledStaticShapesBakeCanvas = null;
    pooledStaticShapesBakeCtx = null;
  }
}

/**
 * Renders non-parallax static `backgroundShapes[]` once onto a pooled transparent
 * camera-invariant offscreen canvas so moving cameras (`slow_dolly`, `pan`, `zoom`)
 * blit via a single transformed `drawImage` at 60 FPS without per-frame gradient/shadow re-rasterization.
 */
export function renderCameraInvariantStaticShapesStage(
  targetCtx: CanvasRenderingContext2D,
  opts: {
    key: string;
    width: number;
    height: number;
    drawShapes: (offCtx: CanvasRenderingContext2D) => void;
  },
): boolean {
  const { key, width, height, drawShapes } = opts;
  const rw = Math.max(1, Math.round(width));
  const rh = Math.max(1, Math.round(height));
  if (typeof document === 'undefined' || rw <= 8 || rh <= 8) return false;

  const needsRebake =
    !pooledStaticShapesBakeCanvas ||
    !pooledStaticShapesBakeCtx ||
    !lastStaticShapesBakeMeta ||
    lastStaticShapesBakeMeta.key !== key ||
    lastStaticShapesBakeMeta.width !== rw ||
    lastStaticShapesBakeMeta.height !== rh;

  if (needsRebake) {
    if (!pooledStaticShapesBakeCanvas) {
      pooledStaticShapesBakeCanvas = document.createElement('canvas');
      pooledStaticShapesBakeCtx = pooledStaticShapesBakeCanvas.getContext('2d');
    }
    if (!pooledStaticShapesBakeCanvas || !pooledStaticShapesBakeCtx) return false;
    if (pooledStaticShapesBakeCanvas.width !== rw || pooledStaticShapesBakeCanvas.height !== rh) {
      pooledStaticShapesBakeCanvas.width = rw;
      pooledStaticShapesBakeCanvas.height = rh;
    }
    const bakeCtx = pooledStaticShapesBakeCtx;
    bakeCtx.save();
    bakeCtx.setTransform(1, 0, 0, 1, 0, 0);
    bakeCtx.clearRect(0, 0, rw, rh);
    drawShapes(bakeCtx);
    bakeCtx.restore();
    lastStaticShapesBakeMeta = { key, width: rw, height: rh };
  }

  targetCtx.drawImage(pooledStaticShapesBakeCanvas!, 0, 0, rw, rh, 0, 0, width, height);
  return true;
}

export function shouldRebakeStaticBackground(
  prev: { key: string; width: number; height: number; cam: StaticBgBakeCameraState } | null,
  nextKey: string,
  width: number,
  height: number,
  nextCam: StaticBgBakeCameraState,
): boolean {
  if (!prev) return true;
  if (prev.key !== nextKey || prev.width !== width || prev.height !== height) return true;
  const p = prev.cam;
  return (
    Math.abs(p.stageScale - nextCam.stageScale) > 0.015 ||
    Math.abs(p.bgScale - nextCam.bgScale) > 0.015 ||
    Math.abs(p.offsetX - nextCam.offsetX) > 2.0 ||
    Math.abs(p.offsetY - nextCam.offsetY) > 2.0 ||
    Math.abs(p.orbitDeg - nextCam.orbitDeg) > 1.5 ||
    Math.abs(p.pitchDeg - nextCam.pitchDeg) > 1.5 ||
    Math.abs(p.rotationRad - nextCam.rotationRad) > 0.015 ||
    Math.abs(p.dofBlurPx - nextCam.dofBlurPx) > 0.35
  );
}

/**
 * Pooled offscreen Static Background + DoF Bake Cache.
 * Re-bakes the background stage + mobile-safe DoF blur ONLY when shot key or camera delta
 * exceeds threshold; subsequent 60 FPS frames execute a single hardware-accelerated drawImage blit.
 */
export function renderCachedStaticBackgroundStage<TMeta>(
  targetCtx: CanvasRenderingContext2D,
  opts: {
    key: string;
    width: number;
    height: number;
    cam: StaticBgBakeCameraState;
    enabled: boolean;
    drawBg: (ctx: CanvasRenderingContext2D) => TMeta;
  },
): TMeta {
  const { key, width, height, cam, enabled, drawBg } = opts;
  const rw = Math.max(1, Math.round(width));
  const rh = Math.max(1, Math.round(height));

  if (!enabled || typeof document === 'undefined' || rw <= 8 || rh <= 8) {
    let outMeta!: TMeta;
    if (cam.dofBlurPx > 0.45) {
      renderWithMobileSafeBlur(targetCtx, width, height, cam.dofBlurPx, (bCtx) => {
        outMeta = drawBg(bCtx);
      });
    } else {
      outMeta = drawBg(targetCtx);
    }
    return outMeta;
  }

  const needsRebake =
    !pooledStaticBgBakeCanvas ||
    !pooledStaticBgBakeCtx ||
    shouldRebakeStaticBackground(lastStaticBgBakeMeta, key, rw, rh, cam);

  if (needsRebake) {
    if (!pooledStaticBgBakeCanvas) {
      pooledStaticBgBakeCanvas = document.createElement('canvas');
      pooledStaticBgBakeCtx = pooledStaticBgBakeCanvas.getContext('2d');
    }
    if (!pooledStaticBgBakeCanvas || !pooledStaticBgBakeCtx) {
      let fallbackMeta!: TMeta;
      if (cam.dofBlurPx > 0.45) {
        renderWithMobileSafeBlur(targetCtx, width, height, cam.dofBlurPx, (bCtx) => {
          fallbackMeta = drawBg(bCtx);
        });
      } else {
        fallbackMeta = drawBg(targetCtx);
      }
      return fallbackMeta;
    }
    if (pooledStaticBgBakeCanvas.width !== rw || pooledStaticBgBakeCanvas.height !== rh) {
      pooledStaticBgBakeCanvas.width = rw;
      pooledStaticBgBakeCanvas.height = rh;
    }
    const bakeCtx = pooledStaticBgBakeCtx;
    bakeCtx.save();
    bakeCtx.setTransform(1, 0, 0, 1, 0, 0);
    bakeCtx.clearRect(0, 0, rw, rh);
    let bakedMeta!: TMeta;
    if (cam.dofBlurPx > 0.45) {
      renderWithMobileSafeBlur(bakeCtx, width, height, cam.dofBlurPx, (bCtx) => {
        bakedMeta = drawBg(bCtx);
      });
    } else {
      bakedMeta = drawBg(bakeCtx);
    }
    bakeCtx.restore();

    lastStaticBgBakeMeta = {
      key,
      width: rw,
      height: rh,
      cam: {
        stageScale: cam.stageScale,
        bgScale: cam.bgScale,
        offsetX: cam.offsetX,
        offsetY: cam.offsetY,
        orbitDeg: cam.orbitDeg,
        pitchDeg: cam.pitchDeg,
        rotationRad: cam.rotationRad,
        dofBlurPx: cam.dofBlurPx,
      },
      meta: bakedMeta,
    };
  }

  targetCtx.drawImage(pooledStaticBgBakeCanvas!, 0, 0, rw, rh, 0, 0, width, height);
  return lastStaticBgBakeMeta!.meta as TMeta;
}

const CSS_NAMED_COLOR_HEX: Record<string, string> = {
  aliceblue: '#F0F8FF', antiquewhite: '#FAEBD7', aqua: '#00FFFF', aquamarine: '#7FFFD4',
  azure: '#F0FFFF', beige: '#F5F5DC', bisque: '#FFE4C4', black: '#000000',
  blanchedalmond: '#FFEBCD', blue: '#0000FF', blueviolet: '#8A2BE2', brown: '#A52A2A',
  burlywood: '#DEB887', cadetblue: '#5F9EA0', chartreuse: '#7FFF00', chocolate: '#D2691E',
  coral: '#FF7F50', cornflowerblue: '#6495ED', cornsilk: '#FFF8DC', crimson: '#DC143C',
  cyan: '#00FFFF', darkblue: '#00008B', darkcyan: '#008B8B', darkgoldenrod: '#B8860B',
  darkgray: '#A9A9A9', darkgreen: '#006400', darkgrey: '#A9A9A9', darkkhaki: '#BDB76B',
  darkmagenta: '#8B008B', darkolivegreen: '#556B2F', darkorange: '#FF8C00', darkorchid: '#9932CC',
  darkred: '#8B0000', darksalmon: '#E9967A', darkseagreen: '#8FBC8F', darkslateblue: '#483D8B',
  darkslategray: '#2F4F4F', darkslategrey: '#2F4F4F', darkturquoise: '#00CED1', darkviolet: '#9400D3',
  deeppink: '#FF1493', deepskyblue: '#00BFFF', dimgray: '#696969', dimgrey: '#696969',
  dodgerblue: '#1E90FF', firebrick: '#B22222', floralwhite: '#FFFAF0', forestgreen: '#228B22',
  fuchsia: '#FF00FF', gainsboro: '#DCDCDC', ghostwhite: '#F8F8FF', gold: '#FFD700',
  goldenrod: '#DAA520', gray: '#808080', green: '#008000', greenyellow: '#ADFF2F',
  grey: '#808080', honeydew: '#F0FFF0', hotpink: '#FF69B4', indianred: '#CD5C5C',
  indigo: '#4B0082', ivory: '#FFFFF0', khaki: '#F0E68C', lavender: '#E6E6FA',
  lavenderblush: '#FFF0F5', lawngreen: '#7CFC00', lemonchiffon: '#FFFACD', lightblue: '#ADD8E6',
  lightcoral: '#F08080', lightcyan: '#E0FFFF', lightgoldenrodyellow: '#FAFAD2', lightgray: '#D3D3D3',
  lightgreen: '#90EE90', lightgrey: '#D3D3D3', lightpink: '#FFB6C1', lightsalmon: '#FFA07A',
  lightseagreen: '#20B2AA', lightskyblue: '#87CEFA', lightslategray: '#778899', lightslategrey: '#778899',
  lightsteelblue: '#B0C4DE', lightyellow: '#FFFFE0', lime: '#00FF00', limegreen: '#32CD32',
  linen: '#FAF0E6', magenta: '#FF00FF', maroon: '#800000', mediumaquamarine: '#66CDAA',
  mediumblue: '#0000CD', mediumorchid: '#BA55D3', mediumpurple: '#9370DB', mediumseagreen: '#3CB371',
  mediumslateblue: '#7B68EE', mediumspringgreen: '#00FA9A', mediumturquoise: '#48D1CC', mediumvioletred: '#C71585',
  midnightblue: '#191970', mintcream: '#F5FFFA', mistyrose: '#FFE4E1', moccasin: '#FFE4B5',
  navajowhite: '#FFDEAD', navy: '#000080', oldlace: '#FDF5E6', olive: '#808000',
  olivedrab: '#6B8E23', orange: '#FFA500', orangered: '#FF4500', orchid: '#DA70D6',
  palegoldenrod: '#EEE8AA', palegreen: '#98FB98', paleturquoise: '#AFEEEE', palevioletred: '#DB7093',
  papayawhip: '#FFEFD5', peachpuff: '#FFDAB9', peru: '#CD853F', pink: '#FFC0CB',
  plum: '#DDA0DD', powderblue: '#B0E0E6', purple: '#800080', rebeccapurple: '#663399',
  red: '#FF0000', rosybrown: '#BC8F8F', royalblue: '#4169E1', saddlebrown: '#8B4513',
  salmon: '#FA8072', sandybrown: '#F4A460', seagreen: '#2E8B57', seashell: '#FFF5EE',
  sienna: '#A0522D', silver: '#C0C0C0', skyblue: '#87CEEB', slateblue: '#6A5ACD',
  slategray: '#708090', slategrey: '#708090', snow: '#FFFAFA', springgreen: '#00FF7F',
  steelblue: '#4682B4', tan: '#D2B48C', teal: '#008080', thistle: '#D8BFD8',
  tomato: '#FF6347', turquoise: '#40E0D0', violet: '#EE82EE', wheat: '#F5DEB3',
  white: '#FFFFFF', whitesmoke: '#F5F5F5', yellow: '#FFFF00', yellowgreen: '#9ACD32',
  // Common non-W3C artistic color aliases frequently used in vector JSON
  amber: '#F59E0B', saffron: '#FF9933', ochre: '#CC7722', cream: '#FFFDD0',
  charcoal: '#36454F', bronze: '#CD7F32', copper: '#B87333', terracotta: '#E2725B',
  emerald: '#10B981', jade: '#00A86B', ruby: '#E0115F', sapphire: '#0F52BA',
  burgundy: '#800020', mauve: '#E0B0FF', peach: '#FFE5B4', chestnut: '#954535',
};

/**
 * Universal CSS/Canvas color validator & normalizer:
 * Accepts `#RGB`, `#RGBA`, `#RRGGBB`, `#RRGGBBAA`, comma/space `rgb()`/`rgba()`,
 * `hsl()`/`hsla()`, W3C named CSS colors + artistic aliases, and optionally `'none'`/`'transparent'`.
 * Guarantees Canvas 2D NEVER receives an invalid color string that silently defaults to `#000000`.
 */
export function sanitizeUniversalBlueprintColor(raw: unknown, allowNone = false): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  if (allowNone && (lower === 'none' || lower === 'transparent')) {
    return 'none';
  }
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed)) {
    return trimmed;
  }
  if (
    /^rgba?\(\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*,\s*\d{1,3}%?(\s*,\s*(\d+(\.\d+)?|\.\d+)%?)?\s*\)$/i.test(trimmed) ||
    /^rgba?\(\s*\d{1,3}%?\s+\d{1,3}%?\s+\d{1,3}%?(\s*\/\s*(\d+(\.\d+)?|\.\d+)%?)?\s*\)$/i.test(trimmed)
  ) {
    return trimmed;
  }
  if (
    /^hsla?\(\s*-?\d+(\.\d+)?(deg|rad|turn)?\s*,\s*\d{1,3}(\.\d+)?%\s*,\s*\d{1,3}(\.\d+)?%(\s*,\s*(\d+(\.\d+)?|\.\d+)%?)?\s*\)$/i.test(
      trimmed,
    ) ||
    /^hsla?\(\s*-?\d+(\.\d+)?(deg|rad|turn)?\s+\d{1,3}(\.\d+)?%\s+\d{1,3}(\.\d+)?%(\s*\/\s*(\d+(\.\d+)?|\.\d+)%?)?\s*\)$/i.test(
      trimmed,
    )
  ) {
    return trimmed;
  }
  const namedHex = CSS_NAMED_COLOR_HEX[lower];
  if (namedHex) return namedHex;
  return undefined;
}

function splitCssGradientArgs(inner: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function parseCssGradientString(raw: string): BlueprintShapeGradient | undefined {
  const trimmed = raw.trim();
  const match = /^(linear|radial)-gradient\(([\s\S]+)\)$/i.exec(trimmed);
  if (!match) return undefined;
  const type: 'linear' | 'radial' = match[1].toLowerCase() === 'radial' ? 'radial' : 'linear';
  const parts = splitCssGradientArgs(match[2]);
  if (parts.length < 2) return undefined;
  let angleDeg: number | undefined;
  let cx: number | undefined;
  let cy: number | undefined;
  let startIdx = 0;
  const first = parts[0].toLowerCase();
  if (type === 'linear') {
    const degMatch = /^(-?\d+(?:\.\d+)?)deg$/.exec(first);
    const turnMatch = /^(-?\d+(?:\.\d+)?)turn$/.exec(first);
    const radMatch = /^(-?\d+(?:\.\d+)?)rad$/.exec(first);
    if (degMatch) {
      angleDeg = Number.parseFloat(degMatch[1]);
      startIdx = 1;
    } else if (turnMatch) {
      angleDeg = Number.parseFloat(turnMatch[1]) * 360;
      startIdx = 1;
    } else if (radMatch) {
      angleDeg = (Number.parseFloat(radMatch[1]) * 180) / Math.PI;
      startIdx = 1;
    } else if (first.startsWith('to ')) {
      if (first.includes('bottom') && first.includes('right')) angleDeg = 135;
      else if (first.includes('bottom') && first.includes('left')) angleDeg = 225;
      else if (first.includes('top') && first.includes('right')) angleDeg = 45;
      else if (first.includes('top') && first.includes('left')) angleDeg = 315;
      else if (first.includes('right')) angleDeg = 90;
      else if (first.includes('left')) angleDeg = 270;
      else if (first.includes('top')) angleDeg = 0;
      else angleDeg = 180;
      startIdx = 1;
    }
  } else if (first.includes('circle') || first.includes('ellipse') || first.includes('at ')) {
    const atMatch = /at\s+([a-z0-9.%-]+)(?:\s+([a-z0-9.%-]+))?/i.exec(first);
    if (atMatch) {
      const parsePos = (tok: string | undefined, axis: 'x' | 'y'): number | undefined => {
        if (!tok) return undefined;
        const t = tok.toLowerCase();
        if (t === 'center') return 0.5;
        if (axis === 'x' && t === 'left') return 0.15;
        if (axis === 'x' && t === 'right') return 0.85;
        if (axis === 'y' && t === 'top') return 0.15;
        if (axis === 'y' && t === 'bottom') return 0.85;
        if (t.endsWith('%')) {
          const n = Number.parseFloat(t.slice(0, -1));
          if (Number.isFinite(n)) return Math.max(0, Math.min(1, n / 100));
        }
        return undefined;
      };
      cx = parsePos(atMatch[1], 'x');
      cy = parsePos(atMatch[2] || 'center', 'y');
    }
    startIdx = 1;
  }
  const stopTokens = parts.slice(startIdx, startIdx + 6);
  if (stopTokens.length < 2) return undefined;
  const stops: Array<{ offset: number; color: string }> = [];
  stopTokens.forEach((tok, idx) => {
    const pctMatch = /^(.*?)\s+(\d+(?:\.\d+)?)%?$/.exec(tok);
    const colRaw = pctMatch ? pctMatch[1].trim() : tok.trim();
    const col = sanitizeUniversalBlueprintColor(colRaw, false);
    if (!col) return;
    const offRaw = pctMatch ? Number.parseFloat(pctMatch[2]) : undefined;
    const off =
      offRaw !== undefined && Number.isFinite(offRaw)
        ? Math.max(0, Math.min(1, offRaw > 1.001 ? offRaw / 100 : offRaw))
        : idx / Math.max(1, stopTokens.length - 1);
    stops.push({ offset: Number(off.toFixed(3)), color: col });
  });
  if (stops.length < 2) return undefined;
  return {
    type,
    ...(angleDeg !== undefined ? { angleDeg: Number(Math.max(-360, Math.min(360, angleDeg)).toFixed(1)) } : {}),
    ...(cx !== undefined ? { cx: Number(cx.toFixed(3)) } : {}),
    ...(cy !== undefined ? { cy: Number(cy.toFixed(3)) } : {}),
    stops,
  };
}

/**
 * Normalizes any gradient representation (`{ type, stops }`, `{ colors }`, `{ from, to }`,
 * `{ startColor, endColor }`, color arrays, or CSS `linear-gradient(...)`/`radial-gradient(...)` strings)
 * into a canonical `BlueprintShapeGradient`.
 */
export function normalizeUniversalBlueprintGradient(raw: unknown): BlueprintShapeGradient | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'string') {
    return parseCssGradientString(raw);
  }
  if (Array.isArray(raw)) {
    const validColors = raw
      .slice(0, 6)
      .map((entry) => (typeof entry === 'string' ? sanitizeUniversalBlueprintColor(entry, false) : undefined))
      .filter((col): col is string => Boolean(col));
    if (validColors.length < 2) return undefined;
    return {
      type: 'linear',
      angleDeg: 180,
      stops: validColors.map((color, idx) => ({
        offset: Number((idx / Math.max(1, validColors.length - 1)).toFixed(3)),
        color,
      })),
    };
  }
  if (typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  const type = rec.type === 'radial' ? 'radial' : 'linear';
  let rawStops: unknown[] | null = Array.isArray(rec.stops)
    ? rec.stops
    : Array.isArray(rec.colors)
      ? rec.colors
      : null;
  if (!rawStops) {
    const startCol = rec.from ?? rec.startColor ?? rec.start ?? rec.color1 ?? rec.innerColor;
    const midCol = rec.via ?? rec.midColor ?? rec.mid;
    const endCol = rec.to ?? rec.endColor ?? rec.end ?? rec.color2 ?? rec.outerColor;
    if (typeof startCol === 'string' && typeof endCol === 'string') {
      rawStops = typeof midCol === 'string' ? [startCol, midCol, endCol] : [startCol, endCol];
    }
  }
  if (!rawStops || rawStops.length < 2) return undefined;
  const stops: Array<{ offset: number; color: string; opacity?: number }> = [];
  rawStops.slice(0, 6).forEach((entry, idx) => {
    if (typeof entry === 'string') {
      const col = sanitizeUniversalBlueprintColor(entry, false);
      if (col) {
        stops.push({ offset: Number((idx / Math.max(1, Math.min(rawStops!.length, 6) - 1)).toFixed(3)), color: col });
      }
      return;
    }
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const sObj = entry as Record<string, unknown>;
      const col = sanitizeUniversalBlueprintColor(sObj.color, false);
      if (!col) return;
      let parsedOff: number | undefined;
      if (typeof sObj.offset === 'number' && Number.isFinite(sObj.offset)) {
        parsedOff = sObj.offset > 1.001 ? sObj.offset / 100 : sObj.offset;
      } else if (typeof sObj.offset === 'string') {
        const cleaned = sObj.offset.trim();
        const isPct = cleaned.endsWith('%');
        const num = Number.parseFloat(cleaned.replace('%', ''));
        if (Number.isFinite(num)) parsedOff = isPct || num > 1.001 ? num / 100 : num;
      }
      const off =
        parsedOff !== undefined
          ? Math.max(0, Math.min(1, parsedOff))
          : idx / Math.max(1, Math.min(rawStops!.length, 6) - 1);
      const rawOpacity = sObj.opacity;
      const stopOpacity =
        typeof rawOpacity === 'number' && Number.isFinite(rawOpacity)
          ? Number(Math.max(0, Math.min(1, rawOpacity)).toFixed(3))
          : undefined;
      stops.push({
        offset: Number(off.toFixed(3)),
        color: col,
        ...(stopOpacity !== undefined ? { opacity: stopOpacity } : {}),
      });
    }
  });
  if (stops.length < 2) return undefined;
  const rawAngle =
    typeof rec.angleDeg === 'number' && Number.isFinite(rec.angleDeg)
      ? rec.angleDeg
      : typeof rec.angle === 'number' && Number.isFinite(rec.angle)
        ? rec.angle
        : undefined;
  const angleDeg =
    rawAngle !== undefined ? Number(Math.max(-360, Math.min(360, rawAngle)).toFixed(1)) : undefined;
  const clampUnit = (v: unknown): number | undefined => {
    let n: number | undefined;
    if (typeof v === 'number' && Number.isFinite(v)) {
      n = Math.abs(v) > 1.5 ? v / 100 : v;
    } else if (typeof v === 'string') {
      const cleaned = v.trim();
      const isPct = cleaned.endsWith('%');
      const parsed = Number.parseFloat(cleaned.replace('%', ''));
      if (Number.isFinite(parsed)) n = isPct || Math.abs(parsed) > 1.5 ? parsed / 100 : parsed;
    }
    return n !== undefined ? Number(Math.max(-1, Math.min(2, n)).toFixed(3)) : undefined;
  };
  const cx = clampUnit(rec.cx);
  const cy = clampUnit(rec.cy);
  const rawRUnit = clampUnit(rec.r);
  const r = rawRUnit !== undefined && rawRUnit > 0 ? Number(Math.max(0.05, Math.min(2, rawRUnit)).toFixed(3)) : undefined;
  const x1 = clampUnit(rec.x1);
  const y1 = clampUnit(rec.y1);
  const x2 = clampUnit(rec.x2);
  const y2 = clampUnit(rec.y2);
  return {
    type,
    ...(angleDeg !== undefined ? { angleDeg } : {}),
    ...(x1 !== undefined ? { x1 } : {}),
    ...(y1 !== undefined ? { y1 } : {}),
    ...(x2 !== undefined ? { x2 } : {}),
    ...(y2 !== undefined ? { y2 } : {}),
    ...(cx !== undefined ? { cx } : {}),
    ...(cy !== undefined ? { cy } : {}),
    ...(r !== undefined ? { r } : {}),
    stops,
  };
}

function parseRgbComponents(col?: string): { r: number; g: number; b: number; a: number } | undefined {
  if (!col) return undefined;
  const t = col.trim();
  if (!t) return undefined;
  if (/^#[0-9a-f]{6}$/i.test(t)) {
    return {
      r: Number.parseInt(t.slice(1, 3), 16),
      g: Number.parseInt(t.slice(3, 5), 16),
      b: Number.parseInt(t.slice(5, 7), 16),
      a: 1,
    };
  }
  if (/^#[0-9a-f]{8}$/i.test(t)) {
    return {
      r: Number.parseInt(t.slice(1, 3), 16),
      g: Number.parseInt(t.slice(3, 5), 16),
      b: Number.parseInt(t.slice(5, 7), 16),
      a: Number.parseInt(t.slice(7, 9), 16) / 255,
    };
  }
  if (/^#[0-9a-f]{3,4}$/i.test(t)) {
    const r = Number.parseInt(t[1] + t[1], 16);
    const g = Number.parseInt(t[2] + t[2], 16);
    const b = Number.parseInt(t[3] + t[3], 16);
    const a = t.length === 5 ? Number.parseInt(t[4] + t[4], 16) / 255 : 1;
    return { r, g, b, a };
  }
  const rgbMatch =
    /^rgba?\(\s*(\d{1,3}(?:\.\d+)?)(%?)\s*[,\s]\s*(\d{1,3}(?:\.\d+)?)(%?)\s*[,\s]\s*(\d{1,3}(?:\.\d+)?)(%?)(?:\s*[,/]\s*(\d*(?:\.\d+)?)(%?))?\s*\)$/i.exec(
      t,
    );
  if (rgbMatch) {
    const parseChan = (val: string, pct: string) => {
      const n = Number.parseFloat(val);
      const scaled = pct === '%' ? (n / 100) * 255 : n;
      return Math.max(0, Math.min(255, Math.round(scaled)));
    };
    let a = 1;
    if (rgbMatch[7]) {
      const rawA = Number.parseFloat(rgbMatch[7]);
      a = Math.max(0, Math.min(1, rgbMatch[8] === '%' ? rawA / 100 : rawA));
    }
    return {
      r: parseChan(rgbMatch[1], rgbMatch[2]),
      g: parseChan(rgbMatch[3], rgbMatch[4]),
      b: parseChan(rgbMatch[5], rgbMatch[6]),
      a,
    };
  }
  const hslMatch =
    /^hsla?\(\s*(-?\d+(?:\.\d+)?)(deg|rad|turn)?\s*[,\s]\s*(\d{1,3}(?:\.\d+)?)%\s*[,\s]\s*(\d{1,3}(?:\.\d+)?)%(?:\s*[,/]\s*(\d*(?:\.\d+)?)(%?))?\s*\)$/i.exec(
      t,
    );
  if (hslMatch) {
    let h = Number.parseFloat(hslMatch[1]);
    const unit = (hslMatch[2] || 'deg').toLowerCase();
    if (unit === 'rad') h = (h * 180) / Math.PI;
    else if (unit === 'turn') h = h * 360;
    h = ((h % 360) + 360) % 360;
    const s = Math.max(0, Math.min(100, Number.parseFloat(hslMatch[3]))) / 100;
    const l = Math.max(0, Math.min(100, Number.parseFloat(hslMatch[4]))) / 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let rp = 0;
    let gp = 0;
    let bp = 0;
    if (h < 60) [rp, gp, bp] = [c, x, 0];
    else if (h < 120) [rp, gp, bp] = [x, c, 0];
    else if (h < 180) [rp, gp, bp] = [0, c, x];
    else if (h < 240) [rp, gp, bp] = [0, x, c];
    else if (h < 300) [rp, gp, bp] = [x, 0, c];
    else [rp, gp, bp] = [c, 0, x];
    let a = 1;
    if (hslMatch[5]) {
      const rawA = Number.parseFloat(hslMatch[5]);
      a = Math.max(0, Math.min(1, hslMatch[6] === '%' ? rawA / 100 : rawA));
    }
    return {
      r: Math.max(0, Math.min(255, Math.round((rp + m) * 255))),
      g: Math.max(0, Math.min(255, Math.round((gp + m) * 255))),
      b: Math.max(0, Math.min(255, Math.round((bp + m) * 255))),
      a,
    };
  }
  const named = CSS_NAMED_COLOR_HEX[t.toLowerCase()];
  if (named) return parseRgbComponents(named);
  return undefined;
}

function rgbToHex6(r: number, g: number, b: number): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return `#${cr.toString(16).padStart(2, '0')}${cg.toString(16).padStart(2, '0')}${cb.toString(16).padStart(2, '0')}`;
}

function rgbToHsl01(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) * 0.5;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: (h / 6) * 360, s, l };
}

function hsl01ToRgb(hDeg: number, s: number, l: number): { r: number; g: number; b: number } {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const cs = Math.max(0, Math.min(1, s));
  const cl = Math.max(0, Math.min(1, l));
  if (cs === 0) {
    const v = Math.round(cl * 255);
    return { r: v, g: v, b: v };
  }
  const q = cl < 0.5 ? cl * (1 + cs) : cl + cs - cl * cs;
  const p = 2 * cl - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return {
    r: Math.round(hue2rgb(h + 1 / 3) * 255),
    g: Math.round(hue2rgb(h) * 255),
    b: Math.round(hue2rgb(h - 1 / 3) * 255),
  };
}

/**
 * Converts any valid CSS color (`#RGB`, `#RGBA`, `#RRGGBB`, `#RRGGBBAA`, `rgb()`, `rgba()`,
 * `hsl()`, `hsla()`, W3C named color, or artistic alias) to a canonical `#RRGGBB` hex string.
 */
export function cssColorToHex6(col?: string): string | undefined {
  if (!col) return undefined;
  const rgb = parseRgbComponents(col);
  return rgb ? rgbToHex6(rgb.r, rgb.g, rgb.b) : undefined;
}

/**
 * Extracts a `#RRGGBB` color from a flat hex/rgb/hsl/named color OR from a gradient's
 * midtone stop (`~0.45–0.55`, or interpolated midpoint for 2-stop gradients) instead of
 * `stops[0]`, preventing bright highlight or dark shadow stop leakage.
 */
export function extractRepresentativeHexColor(rawFill: unknown, rawGradient?: unknown): string | undefined {
  if (typeof rawFill === 'string') {
    const direct = cssColorToHex6(sanitizeUniversalBlueprintColor(rawFill, false));
    if (direct) return direct;
  }
  const grad = normalizeUniversalBlueprintGradient(rawGradient ?? rawFill);
  if (grad && grad.stops.length > 0) {
    const validStops = grad.stops
      .map((st) => ({
        offset: Number.isFinite(st.offset) ? Math.max(0, Math.min(1, st.offset)) : 0.5,
        rgb: parseRgbComponents(st.color),
      }))
      .filter((s): s is { offset: number; rgb: { r: number; g: number; b: number; a: number } } => Boolean(s.rgb))
      .sort((a, b) => a.offset - b.offset);

    if (validStops.length === 0) return undefined;
    if (validStops.length === 1) {
      return rgbToHex6(validStops[0].rgb.r, validStops[0].rgb.g, validStops[0].rgb.b);
    }

    // Prefer a true midtone stop within [0.35..0.65] closest to 0.50
    let bestMid: (typeof validStops)[number] | undefined;
    let bestDist = Infinity;
    for (const st of validStops) {
      const dist = Math.abs(st.offset - 0.5);
      if (st.offset >= 0.32 && st.offset <= 0.68 && dist < bestDist) {
        bestDist = dist;
        bestMid = st;
      }
    }
    if (bestMid) {
      return rgbToHex6(bestMid.rgb.r, bestMid.rgb.g, bestMid.rgb.b);
    }

    // For 2-stop (or highlight/shadow-only) gradients, interpolate linearly at offset 0.50
    let left = validStops[0];
    let right = validStops[validStops.length - 1];
    for (let i = 0; i < validStops.length - 1; i++) {
      if (validStops[i].offset <= 0.5 && validStops[i + 1].offset >= 0.5) {
        left = validStops[i];
        right = validStops[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, right.offset - left.offset);
    const t = Math.max(0, Math.min(1, (0.5 - left.offset) / span));
    return rgbToHex6(
      left.rgb.r + (right.rgb.r - left.rgb.r) * t,
      left.rgb.g + (right.rgb.g - left.rgb.g) * t,
      left.rgb.b + (right.rgb.b - left.rgb.b) * t,
    );
  }
  return undefined;
}

/**
 * Lightness-preserving gradient retint helper:
 * Shifts a multi-stop `BlueprintShapeGradient` onto `targetColor` while preserving
 * each stop's relative highlight/midtone/shadow lightness depth and alpha transparency.
 */
export function retintGradientPreservingDepth(
  grad: BlueprintShapeGradient,
  targetColor: string,
  sourceMidColor?: string,
): BlueprintShapeGradient {
  const targetRgb = parseRgbComponents(targetColor);
  if (!targetRgb || !Array.isArray(grad.stops) || grad.stops.length === 0) return grad;
  const targetHsl = rgbToHsl01(targetRgb.r, targetRgb.g, targetRgb.b);

  const srcHex = sourceMidColor || extractRepresentativeHexColor(undefined, grad);
  const srcRgb = srcHex ? parseRgbComponents(srcHex) : undefined;
  const srcHsl = srcRgb ? rgbToHsl01(srcRgb.r, srcRgb.g, srcRgb.b) : { h: targetHsl.h, s: targetHsl.s, l: 0.55 };

  const retintedStops = grad.stops.map((st) => {
    const stRgb = parseRgbComponents(st.color);
    if (!stRgb) return st;
    const stHsl = rgbToHsl01(stRgb.r, stRgb.g, stRgb.b);
    const deltaL = stHsl.l - srcHsl.l;
    // Scale lightness delta gently when target is very light or very dark so highlights/shadows never clip flat
    const nextL = Math.max(0.04, Math.min(0.98, targetHsl.l + deltaL * 0.92));
    const satRatio = srcHsl.s > 0.08 ? Math.max(0.65, Math.min(1.28, stHsl.s / srcHsl.s)) : 1.0;
    const nextS = targetHsl.s <= 0.04 ? targetHsl.s : Math.max(0.02, Math.min(1, targetHsl.s * satRatio));
    const outRgb = hsl01ToRgb(targetHsl.h, nextS, nextL);
    const color =
      stRgb.a < 0.995
        ? `rgba(${outRgb.r},${outRgb.g},${outRgb.b},${Number(stRgb.a.toFixed(3))})`
        : rgbToHex6(outRgb.r, outRgb.g, outRgb.b);
    return { offset: st.offset, color };
  });

  return {
    ...grad,
    stops: retintedStops,
  };
}

export interface CinematicCameraFrame {
  /** Scale applied to the background layer (always >= 1.0 so wide shots never expose canvas gutters). */
  bgScale: number;
  /** Scale applied to the subject stage (characters & props). */
  stageScale: number;
  /** Normalized focal pivot in canvas pixels. */
  pivotX: number;
  pivotY: number;
  /** Safe-clamped camera pan offset in pixels. */
  offsetX: number;
  offsetY: number;
  /** Optional subtle camera roll in radians (from customOverride.cameraMatrix or dutch_tilt / rollDeg). */
  rotationRad: number;
  /** Extra vertical framing shift for low_angle / close_up. */
  verticalShiftY: number;
  /** Subject scale modifier (pulls back slightly on `wide` without shrinking backdrop). */
  subjectScaleMultiplier: number;
  /** Depth parallax intensity multiplier. */
  parallaxBoost: number;
  /** Foreground parallax intensity multiplier from depthPreset. */
  fgParallaxMultiplier: number;
  /** Optional atmospheric depth haze opacity from depthPreset. */
  depthHazeAlpha: number;
  /** Resolved canonical camera angle preset. */
  cameraAngle: BlueprintCameraAngle;
  /** True when `cameraAngle === 'over_shoulder'`. */
  isOverShoulder: boolean;
  /** True when `cameraAngle === 'low_angle'` or `'low_angle_hero'`. */
  isLowAngle: boolean;
  /** True when `cameraAngle === 'close_up'`. */
  isCloseUp: boolean;
  /** True when explicit `cameraKeyframes[]` drove this camera frame. */
  hasCameraKeyframes?: boolean;
  /** True when Smart Speaker Auto-Zoom subtly framed an active multi-character speaker. */
  speakerAutoFocusActive?: boolean;
  /** Active 2.5D camera horizontal orbit angle in degrees (-360..360). */
  orbitDeg: number;
  /** Active 2.5D camera vertical pitch angle in degrees (-45..60). */
  pitchDeg: number;
  /** Active 2.5D camera Dutch roll angle in degrees (-25..25). */
  rollDeg: number;
  /** Active 2.5D camera vertical tilt angle in degrees (-30..30). */
  tiltDeg: number;
  /** Resolved camera focus/orbit target X in percentage (0..100, default 50). */
  targetX: number;
  /** Resolved camera focus/orbit target Y in percentage (0..100, default 65). */
  targetY: number;
  /** Ground-plane vertical perspective compression scale (`scaleY` around horizon, 0.72..1.22). */
  groundScaleY: number;
  /** Vertical horizon shift in pixels driven by `pitchDeg` (positive pitch pushes horizon UP). */
  horizonShiftPx: number;
  /** 2.5D sky layer parallax multiplier (`0.25x`). */
  skyParallaxFactor: number;
  /** 2.5D mid-ground hills/architecture parallax multiplier (`0.55x`). */
  midParallaxFactor: number;
  /** 2.5D ground-plane parallax multiplier (`0.85x`). */
  groundParallaxFactor: number;
  /** 2.5D foreground entity parallax multiplier (`1.0x`). */
  fgParallaxFactor: number;
  /** Multi-plane horizontal parallax shift (px) induced by 2.5D camera orbit. */
  orbitParallaxX: number;
  /** Multi-plane vertical parallax shift (px) induced by 2.5D camera tilt/pitch. */
  tiltParallaxY: number;
  /** Subtle clamped 2.5D perspective skew factor induced by orbit/tilt. */
  perspectiveSkewX: number;
  /** Resolved Depth-of-Field background blur radius in px (capped <= 6px for 60fps safety). */
  dofBlurBgPx: number;
  /** Resolved Depth-of-Field foreground blur radius in px (capped <= 6px for 60fps safety). */
  dofBlurFgPx: number;
  /** Resolved Depth-of-Field focus plane zDepth (0 = character stage). */
  dofFocusZ: number;
  /** Resolved directional camera motion-blur strength (0..1, modulated by active camera velocity). */
  motionBlurStrength: number;
  /** Dominant camera motion direction X (-1..1) for directional motion blur streaks. */
  motionBlurDirX: number;
  /** Dominant camera motion direction Y (-1..1) for directional motion blur streaks. */
  motionBlurDirY: number;
  /** Optional animated rack-focus vertical focal plane (0..1) from cameraRigAddon. */
  dofFocalY?: number;
  /** Optional animated rack-focus blur strength (0..6px) from cameraRigAddon. */
  dofBlurAmount?: number;
}

export interface ResolvedLightingMood {
  mood: BlueprintLightingMood;
  rimColor: string;
  isDaylight: boolean;
}

export interface InferredScriptCameraPreset {
  cameraAngle: BlueprintCameraAngle;
  cameraMove: string;
  pitchDeg?: number;
  rollDeg?: number;
  fromOrbitDeg?: number;
  toOrbitDeg?: number;
}

/**
 * Normalizes any camera angle string or alias into a canonical `BlueprintCameraAngle`.
 */
export function normalizeCameraAngleAlias(raw: unknown): BlueprintCameraAngle | undefined {
  if (typeof raw !== 'string') return undefined;
  const norm = raw.trim().toLowerCase().replace(/['’]/g, '').replace(/[\s-]+/g, '_');
  switch (norm) {
    case 'wide':
    case 'medium':
    case 'close_up':
    case 'low_angle':
    case 'over_shoulder':
    case 'eye_level':
    case 'top_bird_eye':
    case 'high_angle':
    case 'low_angle_hero':
    case 'dutch_tilt':
    case 'orbit360':
      return norm;
    case 'closeup':
    case 'close':
      return 'close_up';
    case 'ots':
    case 'over_the_shoulder':
      return 'over_shoulder';
    case 'low':
      return 'low_angle';
    case 'low_hero':
    case 'hero_angle':
      return 'low_angle_hero';
    case 'bird_eye':
    case 'birds_eye':
    case 'bird_view':
    case 'top_down':
    case 'drone':
    case 'drone_shot':
    case 'overhead':
      return 'top_bird_eye';
    case 'high':
      return 'high_angle';
    case 'dutch':
    case 'canted':
      return 'dutch_tilt';
    case 'orbit_360':
    case '360_orbit':
    case 'orbit':
      return 'orbit360';
    case 'eye':
    case 'neutral':
      return 'eye_level';
    default:
      return undefined;
  }
}

/**
 * Automatically maps Hindi & English cinematography cues in shot narration/prompts to
 * 2.5D Cinema Camera Director presets (`top_bird_eye`, `orbit360`, `low_angle_hero`,
 * `dutch_tilt`, `high_angle`).
 */
export function inferCameraPresetFromScriptCue(
  text: string | undefined | null,
): InferredScriptCameraPreset | null {
  const src = (text || '').trim();
  if (!src) return null;

  // 1. 360° Orbit cues ("चारों ओर घूमकर", "orbit 360", "360 orbit", etc.)
  if (
    /चारों\s*(?:ओर|तरफ)\s*(?:घूम(?:कर)?|परिक्रमा|शॉट)|360\s*(?:डिग्री|deg|degree)|orbit\s*360|360\s*orbit|orbit360|circle\s+around|revolve\s+around|orbital\s+shot/i.test(
      src,
    )
  ) {
    return {
      cameraAngle: 'orbit360',
      cameraMove: 'orbit360',
      fromOrbitDeg: 0,
      toOrbitDeg: 360,
    };
  }

  // 2. Top / Bird's-Eye / Drone cues ("ऊपर से", "ड्रोन शॉट", "bird's eye", "top down", "drone shot")
  if (
    /ऊपर\s*से(?:\s*(?:देख(?:ते|ने)?|नज़ारा|नजारा|दृश्य|शॉट))?|आसमान\s*से\s*(?:नीचे|नज़ारा)|ड्रोन\s*शॉट|पक्षी\s*दृष्टि|bird['’]?s?\s*eye|top[\s_-]*down|top[\s_-]*bird[\s_-]*eye|drone\s*shot|aerial\s*(?:view|shot)|overhead\s*shot/i.test(
      src,
    )
  ) {
    return {
      cameraAngle: 'top_bird_eye',
      cameraMove: 'slow_dolly',
      pitchDeg: 42,
    };
  }

  // 3. Low-Angle Hero cues ("नीचे से भव्य", "नीचे से ऊपर", "low angle", "hero angle")
  if (
    /नीचे\s*से\s*(?:भव्य|विशाल|ऊपर|दिख|शॉट|एंगल)|low[\s_-]*angle|low[\s_-]*hero|hero\s*angle|worm['’]?s?\s*eye/i.test(
      src,
    )
  ) {
    return {
      cameraAngle: 'low_angle_hero',
      cameraMove: 'kinetic_push',
      pitchDeg: -24,
    };
  }

  // 4. Dutch Tilt cues ("तिरछा एंगल", "dutch tilt", "canted angle")
  if (
    /तिरछा\s*(?:एंगल|शॉट|कैमरा)|dutch[\s_-]*(?:tilt|angle)|canted\s*(?:angle|shot)|tilted\s*(?:angle|camera)/i.test(
      src,
    )
  ) {
    return {
      cameraAngle: 'dutch_tilt',
      cameraMove: 'beat_pulse',
      rollDeg: 14,
    };
  }

  // 5. High-Angle cues ("high angle", "ऊंचाई से एंगल")
  if (/high[\s_-]*angle|ऊंचाई\s*से\s*(?:एंगल|शॉट|देख)/i.test(src)) {
    return {
      cameraAngle: 'high_angle',
      cameraMove: 'slow_dolly',
      pitchDeg: 22,
    };
  }

  return null;
}

export function evaluateBlueprintEasing(
  t: number,
  easing: BlueprintMotionEasing = 'ease_in_out',
  easingOptions?: BlueprintEasingOptions,
): number {
  const c = Math.max(0, Math.min(1, t));
  if (easingOptions && (easingOptions.cubicBezier !== undefined || easingOptions.spring !== undefined)) {
    const custom = runAddonSafe('universalKeyframeEasing', () => evaluateCustomEasing(c, easingOptions), undefined);
    if (custom !== undefined) return custom;
  }
  const norm = String(easing || 'ease_in_out')
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  switch (norm) {
    case 'linear':
      return c;
    case 'ease_in':
    case 'ease_in_cubic':
      return c * c * c;
    case 'ease_out':
    case 'ease_out_cubic':
      return 1 - Math.pow(1 - c, 3);
    case 'ease_in_out_cubic':
      return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
    case 'ease_out_back': {
      if (c <= 0) return 0;
      if (c >= 1) return 1;
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
    }
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (c < 1 / d1) return n1 * c * c;
      if (c < 2 / d1) {
        const u = c - 1.5 / d1;
        return n1 * u * u + 0.75;
      }
      if (c < 2.5 / d1) {
        const u = c - 2.25 / d1;
        return n1 * u * u + 0.9375;
      }
      const u = c - 2.625 / d1;
      return n1 * u * u + 0.984375;
    }
    case 'snappy_expo':
      return c >= 1 ? 1 : 1 - Math.pow(2, -9 * c);
    case 'spring_soft': {
      if (c <= 0) return 0;
      if (c >= 1) return 1;
      return Math.min(1.04, 1 - Math.exp(-6.2 * c) * Math.cos(c * Math.PI * 2.4));
    }
    case 'ease_in_out':
    default:
      return 0.5 - 0.5 * Math.cos(Math.PI * c);
  }
}

export interface DepthPresetMetrics {
  bgParallax: number;
  stageParallax: number;
  fgParallax: number;
  depthHazeAlpha: number;
}

export function resolveDepthPresetMetrics(
  preset?: BlueprintDepthPreset,
): DepthPresetMetrics {
  switch (preset) {
    case 'flat_2d':
      return { bgParallax: 0.2, stageParallax: 0.4, fgParallax: 0.6, depthHazeAlpha: 0 };
    case 'subtle_parallax':
      return { bgParallax: 0.72, stageParallax: 1.0, fgParallax: 1.24, depthHazeAlpha: 0.05 };
    case 'deep_diorama':
      return { bgParallax: 0.55, stageParallax: 1.15, fgParallax: 1.65, depthHazeAlpha: 0.14 };
    case 'isometric_stage':
      return { bgParallax: 0.62, stageParallax: 1.08, fgParallax: 1.42, depthHazeAlpha: 0.09 };
    case 'cinema_25d':
    default:
      return { bgParallax: 0.85, stageParallax: 1.0, fgParallax: 1.35, depthHazeAlpha: 0.07 };
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function detHash(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export interface SpeakerAutoFocusInput {
  /** True when shot has >= 2 characters on stage. */
  hasMultipleCharacters: boolean;
  /** True when single-speaker / vehicle-mounted speaker shot explicitly enables auto-focus. */
  allowSingleSpeakerFocus?: boolean;
  /** True when a specific on-screen character is actively speaking (`dialogueTurns` or `speakerCharacterId`). */
  isActiveSpeech: boolean;
  /** Normalized horizontal stage position (0..1) of the currently speaking character. */
  activeSpeakerNormX: number;
  /** Optional normalized horizontal stage position (0..1) of the previous dialogue turn's speaker for silky glides. */
  prevSpeakerNormX?: number;
  /** Normalized progress (0..1) within the active dialogue turn (or shot when single-turn). */
  turnProgress?: number;
  /** True when speaker switched from another speaker in `dialogueTurns[]`. */
  isTurnTransition?: boolean;
}

export interface SpeakerAutoFocusAdjustment {
  active: boolean;
  zoomMultiplier: number;
  panOffsetX: number;
  focusNormX: number;
}

/**
 * Pure, deterministic Smart Speaker Auto-Zoom & Framing calculator.
 *
 * When a shot has an active speaker (multi-character, single-speaker monologue, or vehicle speaker) and
 * no manual `cameraKeyframes` / `cameraMatrix` override (and `shot.autoFocusSpeaker !== false`), smoothly
 * eases a subtle 1.09x–1.12x zoom and gentle horizontal pan toward the speaker while clamping
 * safely inside canvas margins so non-speaking characters and HUD pills never clip off-screen.
 */
/**
 * Pure, deterministic closed-form critically damped step response (`f(0) = 0`, `f(1) = 1`).
 * Higher `damping` (`0..1`) yields a gentler, heavier deceleration without any cross-frame state,
 * keeping random-access MP4 frame seeking 100% deterministic.
 */
export function evaluateCriticallyDampedStep(u: number, damping: number): number {
  const c = clamp(u, 0, 1);
  const d = clamp(damping, 0, 1);
  if (d <= 0.0001) return c;
  if (c <= 0) return 0;
  if (c >= 1) return 1;
  // omega = 12 (snappy) down to 4 (silky heavy cinema rig)
  const omega = 12 - d * 8;
  const raw = 1 - (1 + omega * c) * Math.exp(-omega * c);
  const norm = 1 - (1 + omega) * Math.exp(-omega);
  return norm > 1e-6 ? clamp(raw / norm, 0, 1) : c;
}

/**
 * Pure, deterministic cubic Catmull-Rom / Hermite segment interpolation between `p1` and `p2`
 * using neighbor control points `p0` and `p3`. Clamped to avoid unwanted overshoot on tight swings.
 */
function evalCatmullRomSegment(p0: number, p1: number, p2: number, p3: number, u: number): number {
  const t = clamp(u, 0, 1);
  const t2 = t * t;
  const t3 = t2 * t;
  const raw =
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  const lo = Math.min(p0, p1, p2, p3);
  const hi = Math.max(p0, p1, p2, p3);
  return clamp(raw, lo, hi);
}

export function computeSpeakerAutoFocusAdjustment(params: {
  width: number;
  height: number;
  autoFocusSpeaker?: boolean;
  autoFocusDamping?: number;
  hasManualCameraOverride: boolean;
  speakerAutoFocus?: SpeakerAutoFocusInput;
}): SpeakerAutoFocusAdjustment {
  const { width, height, autoFocusSpeaker, autoFocusDamping = 0, hasManualCameraOverride, speakerAutoFocus } = params;
  if (
    autoFocusSpeaker === false ||
    hasManualCameraOverride ||
    !speakerAutoFocus ||
    (!speakerAutoFocus.hasMultipleCharacters && !speakerAutoFocus.allowSingleSpeakerFocus) ||
    !speakerAutoFocus.isActiveSpeech ||
    !Number.isFinite(speakerAutoFocus.activeSpeakerNormX)
  ) {
    return { active: false, zoomMultiplier: 1.0, panOffsetX: 0, focusNormX: 0.5 };
  }

  const isPortrait = height >= width;
  const targetNormX = clamp(speakerAutoFocus.activeSpeakerNormX, 0.14, 0.86);
  const startNormX =
    typeof speakerAutoFocus.prevSpeakerNormX === 'number' && Number.isFinite(speakerAutoFocus.prevSpeakerNormX)
      ? clamp(speakerAutoFocus.prevSpeakerNormX, 0.14, 0.86)
      : 0.5;
  const rawTurnP =
    typeof speakerAutoFocus.turnProgress === 'number' && Number.isFinite(speakerAutoFocus.turnProgress)
      ? clamp(speakerAutoFocus.turnProgress, 0, 1)
      : 0.5;

  const damping = Number.isFinite(autoFocusDamping) ? clamp(autoFocusDamping, 0, 1) : 0;
  // Smooth cubic ease-in across the first ~28% of the turn (or 34% for single-turn shots);
  // optional `autoFocusDamping` widens the settle window and blends in critically damped response.
  const baseRampWindow = speakerAutoFocus.isTurnTransition ? 0.28 : 0.34;
  const rampWindow = damping > 0 ? clamp(baseRampWindow + damping * 0.24, baseRampWindow, 0.65) : baseRampWindow;
  const rampU = clamp(rawTurnP / rampWindow, 0, 1);
  const legacyEaseWeight = clamp(evaluateBlueprintEasing(rampU, 'ease_in_out_cubic'), 0, 1);
  const easeWeight =
    damping > 0
      ? clamp(legacyEaseWeight * (1 - damping) + evaluateCriticallyDampedStep(rampU, damping) * damping, 0, 1)
      : legacyEaseWeight;

  const blendedNormX = startNormX + (targetNormX - startNormX) * easeWeight;
  const offCenterMag = Math.abs(blendedNormX - 0.5); // 0..0.36

  // Target zoom strictly inside 1.09x..1.12x once eased in (subtle 1.095 center -> 1.12x side speaker)
  const targetZoom = clamp(1.095 + offCenterMag * 0.12, 1.09, 1.12);
  const zoomStart = speakerAutoFocus.isTurnTransition ? 1.09 : 1.0;
  const zoomMultiplier = clamp(zoomStart + (targetZoom - zoomStart) * easeWeight, 1.0, 1.12);

  // Gentle horizontal pan toward speaker (positive offsetX shifts left speaker toward center; negative shifts right speaker)
  const deltaNormX = clamp(blendedNormX - 0.5, -0.36, 0.36);
  const panGain = isPortrait ? 0.17 : 0.19;
  const maxSafeShiftPx = width * (isPortrait ? 0.068 : 0.075);
  const rawShiftX = -deltaNormX * width * panGain;
  const panOffsetX = clamp(rawShiftX, -maxSafeShiftPx, maxSafeShiftPx);

  return {
    active: true,
    zoomMultiplier,
    panOffsetX,
    focusNormX: blendedNormX,
  };
}

/**
 * Computes exact minimum background scale required so that ALL 4 viewport corners remain
 * strictly covered under combined translation `(offsetX + orbitParallaxX*d, offsetY + tiltParallaxY*d)`,
 * Dutch rotation (`rotationRad`), and 2.5D perspective skew (`perspectiveSkewX*d`) around `(pivotX, pivotY)`.
 * Prevents blank edge gutters identically in both keyframe and non-keyframe camera modes.
 */
export function computeCameraSafeBgPad(params: {
  width: number;
  height: number;
  pivotX?: number;
  pivotY?: number;
  offsetX?: number;
  offsetY?: number;
  rotationRad?: number;
  perspectiveSkewX?: number;
  orbitParallaxX?: number;
  tiltParallaxY?: number;
  horizonShiftPx?: number;
  pitchDeg?: number;
  depthFactors?: number[];
  safetyMargin?: number;
}): number {
  const width = Math.max(1, params.width);
  const height = Math.max(1, params.height);
  const pivotX = clamp(params.pivotX ?? width * 0.5, 1, width - 1);
  const pivotY = clamp(params.pivotY ?? height * 0.5, 1, height - 1);
  const offsetX = params.offsetX ?? 0;
  const offsetY = params.offsetY ?? 0;
  const rotationRad = params.rotationRad ?? 0;
  const skewBase = params.perspectiveSkewX ?? 0;
  const orbitBase = params.orbitParallaxX ?? 0;
  const tiltBase = params.tiltParallaxY ?? 0;
  const pitchShift = params.horizonShiftPx ?? 0;
  const pitchDegVal = params.pitchDeg ?? 0;
  const depthFactors =
    params.depthFactors && params.depthFactors.length > 0 ? params.depthFactors : [0.42, 1.0];
  const cosR = Math.cos(rotationRad);
  const sinR = Math.sin(rotationRad);
  const hasAnyTransform =
    Math.abs(offsetX) > 0.05 ||
    Math.abs(offsetY) > 0.05 ||
    Math.abs(rotationRad) > 0.0005 ||
    Math.abs(skewBase) > 0.0005 ||
    Math.abs(orbitBase) > 0.05 ||
    Math.abs(tiltBase) > 0.05 ||
    Math.abs(pitchShift) > 0.05 ||
    Math.abs(pitchDegVal) > 0.05;
  if (!hasAnyTransform) return 1;

  const corners: Array<[number, number]> = [
    [-pivotX, -pivotY],
    [width - pivotX, -pivotY],
    [width - pivotX, height - pivotY],
    [-pivotX, height - pivotY],
  ];
  const negPivotX = -pivotX;
  const posPivotX = width - pivotX;
  const negPivotY = -pivotY;
  const posPivotY = height - pivotY;
  let required = 1;

  for (let di = 0; di < depthFactors.length; di++) {
    const df = depthFactors[di];
    const tx = offsetX + orbitBase * df;
    const ty = offsetY + tiltBase * df + pitchShift * (1 - df) * 0.45;
    const skew = skewBase * df;
    const pitchScaleY = Math.max(0.85, 1 + clamp(-pitchDegVal / 220, -0.08, 0.08) * df);
    for (let ci = 0; ci < 4; ci++) {
      const rx = corners[ci][0] - tx;
      const ry = corners[ci][1] - ty;
      // Inverse rotate by -rotationRad
      const ux = rx * cosR + ry * sinR;
      const uy = -rx * sinR + ry * cosR;
      // Inverse horizontal shear (x' = x + skew * y => x = x' - skew * y)
      const lx = ux - skew * uy;
      const ly = uy / pitchScaleY;
      if (lx < 0) required = Math.max(required, lx / negPivotX);
      else if (lx > 0) required = Math.max(required, lx / posPivotX);
      if (ly < 0) required = Math.max(required, ly / negPivotY);
      else if (ly > 0) required = Math.max(required, ly / posPivotY);
    }
  }
  const margin = params.safetyMargin ?? 1.008;
  return Math.max(1, required * margin);
}

/**
 * Unified camera projection vector for explicit parallax layers (`hasExplicitBgParallax`),
 * derived directly from the single immutable `CinematicCameraFrame` with zero duplicated drift math.
 */
export function computeLayerParallaxProjection(
  frame: Pick<CinematicCameraFrame, 'offsetX' | 'offsetY' | 'orbitParallaxX' | 'tiltParallaxY' | 'perspectiveSkewX' | 'stageScale' | 'rotationRad' | 'pivotX' | 'pivotY'>,
  depthFactor = 1.0,
): {
  baseDriftX: number;
  baseDriftY: number;
  zoomDelta: number;
  perspectiveSkewX: number;
  rotationRad: number;
  pivotX: number;
  pivotY: number;
} {
  return {
    baseDriftX: frame.offsetX + (frame.orbitParallaxX || 0) * depthFactor,
    baseDriftY: frame.offsetY + (frame.tiltParallaxY || 0) * depthFactor,
    zoomDelta: frame.stageScale - 1,
    perspectiveSkewX: (frame.perspectiveSkewX || 0) * depthFactor,
    rotationRad: frame.rotationRad,
    pivotX: frame.pivotX,
    pivotY: frame.pivotY,
  };
}

/**
 * Computes exact background scale padding required when the camera is rotated by `rotationRad`
 * so corner triangles never appear regardless of aspect ratio (`9:16` or `16:9`).
 */
function computeRotationSafeBgPad(width: number, height: number, rotationRad: number): number {
  const absRot = Math.abs(rotationRad);
  if (absRot <= 0.001) return 1;
  const absCos = Math.abs(Math.cos(absRot));
  const absSin = Math.abs(Math.sin(absRot));
  const scaleW = (width * absCos + height * absSin) / Math.max(1, width);
  const scaleH = (width * absSin + height * absCos) / Math.max(1, height);
  return Math.max(1, scaleW, scaleH) * 1.03;
}

/**
 * Computes safe-zone-friendly camera scale, focal pivot, pan offsets, and 2.5D depth modifiers
 * combining `shot.camera`, `cameraMove`, `cameraAngle`, `pitchDeg`, `rollDeg`, `orbitDeg`,
 * `fromOrbitDeg`/`toOrbitDeg`, `targetX`/`targetY`, `cameraZoom` (0.6..3.5), `focusTarget`, and
 * optional Smart Speaker Auto-Zoom.
 */
export function computeCinematicCameraFrame(params: {
  width: number;
  height: number;
  shot: BlueprintShotSpec;
  sceneProgress: number;
  pulse: number;
  globalSec?: number;
  speakerAutoFocus?: SpeakerAutoFocusInput;
  prevShot?: BlueprintShotSpec | null;
  _skipCarry?: boolean;
}): CinematicCameraFrame {
  const {
    width,
    height,
    shot,
    sceneProgress,
    pulse,
    globalSec = 0,
    speakerAutoFocus,
    prevShot = null,
    _skipCarry = false,
  } = params;
  const isPortrait = height >= width;

  // Resolve nested `shot.camera` object/string cleanly alongside flat shot fields
  const camObj =
    shot.camera && typeof shot.camera === 'object' && !Array.isArray(shot.camera)
      ? shot.camera
      : undefined;
  const camStr = typeof shot.camera === 'string' && shot.camera.trim() ? shot.camera.trim() : undefined;
  const camStrAngle = camStr ? normalizeCameraAngleAlias(camStr) : undefined;

  const moveRaw =
    shot.cameraMove ||
    camObj?.cameraMove ||
    camObj?.move ||
    (!camStrAngle && camStr ? camStr : undefined) ||
    'slow_dolly';
  const move = moveRaw.toLowerCase().replace(/[\s-]+/g, '_');

  const explicitAngle =
    normalizeCameraAngleAlias(shot.cameraAngle) ||
    normalizeCameraAngleAlias(camObj?.cameraAngle ?? camObj?.angle) ||
    camStrAngle;
  const angle: BlueprintCameraAngle =
    explicitAngle ||
    (move === 'orbit360' || move === 'orbit_360' || move === '360_orbit' ? 'orbit360' : 'medium');

  const focus: BlueprintFocusTarget = shot.focusTarget || camObj?.focusTarget || 'center';
  const rawZoomVal =
    typeof shot.cameraZoom === 'number' && Number.isFinite(shot.cameraZoom)
      ? shot.cameraZoom
      : typeof camObj?.cameraZoom === 'number' && Number.isFinite(camObj.cameraZoom)
        ? camObj.cameraZoom
        : typeof camObj?.zoom === 'number' && Number.isFinite(camObj.zoom)
          ? camObj.zoom
          : undefined;
  const clampedZoom = rawZoomVal !== undefined ? clamp(rawZoomVal, 0.6, 3.5) : undefined;

  const rawShotSmoothing =
    typeof shot.cameraSmoothing === 'number' && Number.isFinite(shot.cameraSmoothing)
      ? shot.cameraSmoothing
      : typeof camObj?.smoothing === 'number' && Number.isFinite(camObj.smoothing)
        ? camObj.smoothing
        : 0;
  const cameraSmoothing = clamp(rawShotSmoothing, 0, 1);

  const rawAutoFocusDamping =
    typeof shot.autoFocusDamping === 'number' && Number.isFinite(shot.autoFocusDamping)
      ? shot.autoFocusDamping
      : typeof camObj?.autoFocusDamping === 'number' && Number.isFinite(camObj.autoFocusDamping)
        ? camObj.autoFocusDamping
        : 0;
  const autoFocusDamping = clamp(rawAutoFocusDamping, 0, 1);

  const carryFromPrevShot =
    shot.carryFromPrevShot === true || camObj?.carryFromPrevShot === true;

  const shotCoordMode: 'percent' | 'normalized' | undefined =
    shot.cameraCoordMode === 'percent' || shot.cameraCoordMode === 'normalized'
      ? shot.cameraCoordMode
      : camObj?.coordMode === 'percent' || camObj?.coordMode === 'normalized'
        ? camObj.coordMode
        : undefined;

  // Studio-grade S-curve cubic-bezier easing by default; optional deterministic smoothing blends critically damped curve
  const effectiveEasing = shot.easing || camObj?.easing || 'ease_in_out_cubic';
  const baseEased = clamp(evaluateBlueprintEasing(sceneProgress, effectiveEasing), 0, 1);
  const eased =
    cameraSmoothing > 0
      ? clamp(
          baseEased * (1 - cameraSmoothing * 0.65) +
            evaluateCriticallyDampedStep(sceneProgress, cameraSmoothing) * (cameraSmoothing * 0.65),
          0,
          1,
        )
      : baseEased;
  const depthMetrics = resolveDepthPresetMetrics(shot.depthPreset);
  const isStaticCamera = move === 'static_crisp' || move === 'static';
  // Organic micro-handheld camera breathing drift (0.28% amplitude, suppressed on static_crisp)
  const driftX = isStaticCamera
    ? 0
    : (Math.sin(globalSec * 0.72) * 0.65 + Math.sin(globalSec * 1.47 + 1.1) * 0.35) * width * 0.0028;
  const driftY = isStaticCamera
    ? 0
    : (Math.cos(globalSec * 0.61 + 0.5) * 0.7 + Math.sin(globalSec * 1.19) * 0.3) * height * 0.0028;
  const explicitShakeSpec =
    (shot as { shake?: BlueprintAddonCameraShake }).shake ??
    (camObj as { shake?: BlueprintAddonCameraShake } | undefined)?.shake;
  const explicitShake = explicitShakeSpec
    ? runAddonSafe('cameraLensShake', () => computeCameraShakeOffset(explicitShakeSpec, sceneProgress, globalSec), { x: 0, y: 0, rotRad: 0 }) || { x: 0, y: 0, rotRad: 0 }
    : null;
  const handheldSpec =
    (shot as { handheld?: CameraHandheldSpec }).handheld ??
    (camObj as { handheld?: CameraHandheldSpec } | undefined)?.handheld;
  const handheldOffset = handheldSpec
    ? runAddonSafe('cameraHandheldSway', () => computeHandheldSwayOffset(handheldSpec, globalSec), { x: 0, y: 0, rotRad: 0 }) || { x: 0, y: 0, rotRad: 0 }
    : null;
  const handheldRollRad = handheldOffset ? handheldOffset.rotRad : 0;
  const driftRollRad = (isStaticCamera
    ? 0
    : Math.sin(globalSec * 0.53 + 0.9) * ((0.14 * Math.PI) / 180)) +
    (explicitShake ? explicitShake.rotRad : 0) +
    handheldRollRad;
  // Deterministic lightning strike camera-shake jolt (damped 4-10px micro-impulse)
  const lightningStrikeState =
    shot.ambientEffect === 'lightning' ? computeLightningStrikeState(globalSec) : null;
  const strikeShakeX =
    (lightningStrikeState ? lightningStrikeState.shakeX : 0) +
    (explicitShake ? explicitShake.x : 0) +
    (handheldOffset ? handheldOffset.x : 0);
  const strikeShakeY =
    (lightningStrikeState ? lightningStrikeState.shakeY : 0) +
    (explicitShake ? explicitShake.y : 0) +
    (handheldOffset ? handheldOffset.y : 0);

  // Angle preset defaults for 2.5D pitch / roll / orbit
  const presetPitchDeg =
    angle === 'top_bird_eye'
      ? 48
      : angle === 'high_angle'
        ? 28
        : angle === 'low_angle_hero'
          ? -30
          : angle === 'low_angle'
            ? -18
            : 0;
  const presetRollDeg = angle === 'dutch_tilt' ? 10 : 0;

  const rawExplicitPitch =
    typeof shot.pitchDeg === 'number' && Number.isFinite(shot.pitchDeg)
      ? shot.pitchDeg
      : typeof camObj?.pitchDeg === 'number' && Number.isFinite(camObj.pitchDeg)
        ? camObj.pitchDeg
        : undefined;
  const hasExplicitPitch = rawExplicitPitch !== undefined || presetPitchDeg !== 0;
  const baseShotPitchDeg = clamp(rawExplicitPitch ?? presetPitchDeg, -45, 60);

  const rawExplicitRoll =
    typeof shot.rollDeg === 'number' && Number.isFinite(shot.rollDeg)
      ? shot.rollDeg
      : typeof camObj?.rollDeg === 'number' && Number.isFinite(camObj.rollDeg)
        ? camObj.rollDeg
        : typeof camObj?.rotationDeg === 'number' && Number.isFinite(camObj.rotationDeg)
          ? camObj.rotationDeg
          : undefined;
  const baseShotRollDeg = clamp(rawExplicitRoll ?? presetRollDeg, -18, 18);

  const rawFromOrbit =
    typeof shot.fromOrbitDeg === 'number' && Number.isFinite(shot.fromOrbitDeg)
      ? shot.fromOrbitDeg
      : typeof camObj?.fromOrbitDeg === 'number' && Number.isFinite(camObj.fromOrbitDeg)
        ? camObj.fromOrbitDeg
        : undefined;
  const rawToOrbit =
    typeof shot.toOrbitDeg === 'number' && Number.isFinite(shot.toOrbitDeg)
      ? shot.toOrbitDeg
      : typeof camObj?.toOrbitDeg === 'number' && Number.isFinite(camObj.toOrbitDeg)
        ? camObj.toOrbitDeg
        : undefined;
  const rawShotOrbit =
    typeof shot.orbitDeg === 'number' && Number.isFinite(shot.orbitDeg)
      ? shot.orbitDeg
      : typeof camObj?.orbitDeg === 'number' && Number.isFinite(camObj.orbitDeg)
        ? camObj.orbitDeg
        : undefined;

  const hasOrbitSweep =
    rawFromOrbit !== undefined ||
    rawToOrbit !== undefined ||
    angle === 'orbit360' ||
    move === 'orbit360' ||
    move === 'orbit_360';
  const resolvedFromOrbitDeg =
    rawFromOrbit !== undefined
      ? clamp(rawFromOrbit, -360, 360)
      : rawToOrbit !== undefined
        ? 0
        : angle === 'orbit360' || move === 'orbit360' || move === 'orbit_360'
          ? 0
          : 0;
  const resolvedToOrbitDeg =
    rawToOrbit !== undefined
      ? clamp(rawToOrbit, -360, 360)
      : rawFromOrbit !== undefined
        ? clamp(resolvedFromOrbitDeg + 360, -360, 360)
        : rawShotOrbit !== undefined
          ? clamp(rawShotOrbit, -360, 360)
          : angle === 'orbit360' || move === 'orbit360' || move === 'orbit_360'
            ? 360
            : 0;
  const baseShotOrbitDeg =
    rawShotOrbit !== undefined ? clamp(rawShotOrbit, -360, 360) : 0;

  const rawTilt =
    typeof shot.tiltDeg === 'number' && Number.isFinite(shot.tiltDeg)
      ? shot.tiltDeg
      : typeof camObj?.tiltDeg === 'number' && Number.isFinite(camObj.tiltDeg)
        ? camObj.tiltDeg
        : undefined;
  const baseShotTiltDeg =
    rawTilt !== undefined ? clamp(rawTilt, -30, 30) : hasExplicitPitch ? clamp(baseShotPitchDeg * 0.5, -30, 30) : 0;

  const targetX = resolveCameraKeyframeTargetPercent(
    shot.targetX ?? shot.orbitTargetX ?? camObj?.targetX ?? camObj?.orbitTargetX,
    50,
    shotCoordMode,
  );
  const targetY = resolveCameraKeyframeTargetPercent(
    shot.targetY ?? shot.orbitTargetY ?? camObj?.targetY ?? camObj?.orbitTargetY,
    65,
    shotCoordMode,
  );

  // Resolve Depth-of-Field optical plane blur (strictly capped <= 6px for 60fps Canvas performance)
  const dofResolved = (() => {
    const raw = shot.depthOfField;
    if (!raw) return { focusZ: 0, bgPx: 0, fgPx: 0 };
    const hasExplicitFocusZ =
      typeof raw === 'object' && typeof raw.focusZ === 'number' && Number.isFinite(raw.focusZ);
    const focusZ = hasExplicitFocusZ ? clamp(raw.focusZ!, -100, 200) : 0;
    const baseBlur =
      typeof raw === 'object' && typeof raw.blurPx === 'number' && Number.isFinite(raw.blurPx)
        ? clamp(raw.blurPx, 0, 6)
        : 3.8;
    if (baseBlur <= 0.05) return { focusZ, bgPx: 0, fgPx: 0 };
    if (!hasExplicitFocusZ) {
      // Boolean depthOfField: true blurs background subtly while keeping foreground characters sharp
      return {
        focusZ,
        bgPx: Number(Math.max(3.2, baseBlur).toFixed(2)),
        fgPx: 0,
      };
    }
    const bgFactor = clamp(Math.abs(focusZ - -15) / 18, 0, 1);
    const fgFactor = clamp(Math.abs(focusZ - 60) / 55, 0, 1);
    return {
      focusZ,
      bgPx: Number((baseBlur * bgFactor).toFixed(2)),
      fgPx: Number((baseBlur * fgFactor * 0.72).toFixed(2)),
    };
  })();

  const rawMotionBlur =
    shot.motionBlur === true
      ? 0.45
      : typeof shot.motionBlur === 'number' && Number.isFinite(shot.motionBlur)
        ? clamp(shot.motionBlur, 0, 1)
        : 0;

  const build25dCameraFx = (
    activeOrbitDeg: number,
    activeTiltDeg: number,
    activePitchDeg: number,
    activeRollDeg: number,
    velDirX: number,
    velDirY: number,
    velMag: number,
  ) => {
    const orbitRad = (activeOrbitDeg * Math.PI) / 180;
    const tiltRad = (activeTiltDeg * Math.PI) / 180;
    const orbitParallaxX = Math.sin(orbitRad) * width * 0.165;
    const tiltParallaxY = Math.sin(tiltRad) * height * 0.11;
    const perspectiveSkewX = clamp(Math.sin(orbitRad) * 0.055 + Math.sin(tiltRad) * 0.02, -0.065, 0.065);
    const orbitBgPad = 1 + Math.abs(Math.sin(orbitRad)) * 0.26 + Math.abs(Math.sin(tiltRad)) * 0.18;

    const pitchBasis = Math.abs(activePitchDeg) > 0.01 ? activePitchDeg : activeTiltDeg;
    const horizonShiftPx = clamp(-pitchBasis * height * 0.0054, -height * 0.26, height * 0.16);
    const groundScaleY =
      pitchBasis >= 0
        ? clamp(1 - (pitchBasis / 60) * 0.34, 0.66, 1.0)
        : clamp(1 + (-pitchBasis / 45) * 0.22, 1.0, 1.25);

    const effectiveBlur =
      rawMotionBlur > 0.01 ? clamp(rawMotionBlur * (0.28 + 0.72 * clamp(velMag, 0, 1)), 0, 1) : 0;
    const vLen = Math.hypot(velDirX, velDirY) || 1;
    return {
      orbitDeg: activeOrbitDeg,
      tiltDeg: activeTiltDeg,
      pitchDeg: activePitchDeg,
      rollDeg: activeRollDeg,
      horizonShiftPx,
      groundScaleY,
      skyParallaxFactor: 0.25,
      midParallaxFactor: 0.55,
      groundParallaxFactor: 0.85,
      fgParallaxFactor: 1.0,
      orbitParallaxX,
      tiltParallaxY,
      perspectiveSkewX,
      orbitBgPad,
      dofBlurBgPx: dofResolved.bgPx,
      dofBlurFgPx: dofResolved.fgPx,
      dofFocusZ: dofResolved.focusZ,
      motionBlurStrength: effectiveBlur,
      motionBlurDirX: velDirX / vLen,
      motionBlurDirY: velDirY / vLen,
    };
  };

  const maybeApplyCarryFromPrevShot = (curFrame: CinematicCameraFrame): CinematicCameraFrame => {
    if (!carryFromPrevShot || !prevShot || _skipCarry) return curFrame;
    const blendWindow = clamp(0.28 + cameraSmoothing * 0.22, 0.28, 0.50);
    if (sceneProgress >= blendWindow) return curFrame;
    const prevEnd = computeCinematicCameraFrame({
      width,
      height,
      shot: prevShot,
      sceneProgress: 1,
      pulse: 0,
      globalSec: Math.max(0, globalSec - 0.001),
      _skipCarry: true,
    });
    const blendU = clamp(sceneProgress / blendWindow, 0, 1);
    const w = evaluateCriticallyDampedStep(blendU, Math.max(0.35, cameraSmoothing));
    const lerp = (a: number, b: number) => a + (b - a) * w;
    const stageScale = Math.max(0.6, lerp(prevEnd.stageScale, curFrame.stageScale));
    const pivotX = lerp(prevEnd.pivotX, curFrame.pivotX);
    const pivotY = lerp(prevEnd.pivotY, curFrame.pivotY);
    const offsetX = lerp(prevEnd.offsetX, curFrame.offsetX);
    const offsetY = lerp(prevEnd.offsetY, curFrame.offsetY);
    const rotationRad = lerp(prevEnd.rotationRad, curFrame.rotationRad);
    const orbitParallaxX = lerp(prevEnd.orbitParallaxX, curFrame.orbitParallaxX);
    const tiltParallaxY = lerp(prevEnd.tiltParallaxY, curFrame.tiltParallaxY);
    const perspectiveSkewX = lerp(prevEnd.perspectiveSkewX, curFrame.perspectiveSkewX);
    const safeCornerPad = computeCameraSafeBgPad({
      width,
      height,
      pivotX,
      pivotY,
      offsetX,
      offsetY,
      rotationRad,
      perspectiveSkewX,
      orbitParallaxX,
      tiltParallaxY,
      horizonShiftPx: lerp(prevEnd.horizonShiftPx, curFrame.horizonShiftPx),
      pitchDeg: lerp(prevEnd.pitchDeg, curFrame.pitchDeg),
    });
    return {
      ...curFrame,
      stageScale,
      bgScale: Math.max(lerp(prevEnd.bgScale, curFrame.bgScale), stageScale, safeCornerPad),
      pivotX,
      pivotY,
      offsetX,
      offsetY,
      rotationRad,
      orbitDeg: lerp(prevEnd.orbitDeg, curFrame.orbitDeg),
      tiltDeg: lerp(prevEnd.tiltDeg, curFrame.tiltDeg),
      pitchDeg: lerp(prevEnd.pitchDeg, curFrame.pitchDeg),
      rollDeg: lerp(prevEnd.rollDeg, curFrame.rollDeg),
      orbitParallaxX,
      tiltParallaxY,
      perspectiveSkewX,
      horizonShiftPx: lerp(prevEnd.horizonShiftPx, curFrame.horizonShiftPx),
      groundScaleY: lerp(prevEnd.groundScaleY, curFrame.groundScaleY),
      targetX: lerp(prevEnd.targetX, curFrame.targetX),
      targetY: lerp(prevEnd.targetY, curFrame.targetY),
    };
  };

  // Multi-point `cameraKeyframes[]` choreography
  const rawKeyframes =
    Array.isArray(shot.cameraKeyframes) && shot.cameraKeyframes.length > 0
      ? shot.cameraKeyframes
      : Array.isArray(camObj?.cameraKeyframes) && camObj.cameraKeyframes.length > 0
        ? camObj.cameraKeyframes
        : Array.isArray(camObj?.keyframes) && camObj.keyframes.length > 0
          ? camObj.keyframes
          : undefined;

  if (rawKeyframes && rawKeyframes.length > 0) {
    const sortedKfs = rawKeyframes
      .map((kf) => {
        if (!kf) return null;
        const rawT =
          typeof kf.t === 'number' && Number.isFinite(kf.t)
            ? kf.t
            : typeof kf.timePct === 'number' && Number.isFinite(kf.timePct)
              ? kf.timePct
              : null;
        if (rawT === null) return null;
        const normT = rawT > 1 ? clamp(rawT / 100, 0, 1) : clamp(rawT, 0, 1);
        const kfPitch =
          typeof kf.pitchDeg === 'number' && Number.isFinite(kf.pitchDeg)
            ? clamp(kf.pitchDeg, -45, 60)
            : baseShotPitchDeg;
        const kfRoll =
          typeof kf.rollDeg === 'number' && Number.isFinite(kf.rollDeg)
            ? clamp(kf.rollDeg, -18, 18)
            : typeof kf.rotationDeg === 'number' && Number.isFinite(kf.rotationDeg)
              ? clamp(kf.rotationDeg, -18, 18)
              : baseShotRollDeg;
        const kfExt = kf as typeof kf & { fromOrbitDeg?: number; toOrbitDeg?: number };
        const hasKfFromOrbit = typeof kfExt.fromOrbitDeg === 'number' && Number.isFinite(kfExt.fromOrbitDeg);
        const hasKfToOrbit = typeof kfExt.toOrbitDeg === 'number' && Number.isFinite(kfExt.toOrbitDeg);
        const kfFromOrbit = hasKfFromOrbit ? clamp(kfExt.fromOrbitDeg!, -360, 360) : undefined;
        const kfToOrbit = hasKfToOrbit ? clamp(kfExt.toOrbitDeg!, -360, 360) : undefined;
        const hasExplicitKfOrbitField =
          (typeof kf.orbitDeg === 'number' && Number.isFinite(kf.orbitDeg)) ||
          hasKfFromOrbit ||
          hasKfToOrbit;
        const kfOrbit =
          typeof kf.orbitDeg === 'number' && Number.isFinite(kf.orbitDeg)
            ? clamp(kf.orbitDeg, -360, 360)
            : kfFromOrbit !== undefined
              ? kfFromOrbit
              : kfToOrbit !== undefined
                ? kfToOrbit
                : hasOrbitSweep
                  ? resolvedFromOrbitDeg + (resolvedToOrbitDeg - resolvedFromOrbitDeg) * normT
                  : baseShotOrbitDeg;
        const kfTilt =
          typeof kf.tiltDeg === 'number' && Number.isFinite(kf.tiltDeg)
            ? clamp(kf.tiltDeg, -30, 30)
            : typeof kf.pitchDeg === 'number' && Number.isFinite(kf.pitchDeg)
              ? clamp(kf.pitchDeg * 0.5, -30, 30)
              : baseShotTiltDeg;
        const kfCoordMode: 'percent' | 'normalized' | undefined =
          kf.coordMode === 'percent' || kf.coordMode === 'normalized'
            ? kf.coordMode
            : shotCoordMode;
        const resolvedKfX = resolveCameraKeyframeTargetPercent(kf.x ?? kf.targetX ?? kf.orbitTargetX, targetX, kfCoordMode);
        const resolvedKfY = resolveCameraKeyframeTargetPercent(kf.y ?? kf.targetY ?? kf.orbitTargetY, 50, kfCoordMode);
        const rawLookX = kf.targetX ?? kf.orbitTargetX;
        const rawLookY = kf.targetY ?? kf.orbitTargetY;
        const hasDistinctLookTarget =
          (typeof kf.x === 'number' && Number.isFinite(kf.x) && typeof rawLookX === 'number' && Number.isFinite(rawLookX)) ||
          (typeof kf.y === 'number' && Number.isFinite(kf.y) && typeof rawLookY === 'number' && Number.isFinite(rawLookY));
        return {
          t: normT,
          x: resolvedKfX,
          y: resolvedKfY,
          lookTargetX: resolveCameraKeyframeTargetPercent(rawLookX, resolvedKfX, kfCoordMode),
          lookTargetY: resolveCameraKeyframeTargetPercent(rawLookY, resolvedKfY, kfCoordMode),
          hasDistinctLookTarget,
          zoom: typeof kf.zoom === 'number' && Number.isFinite(kf.zoom) ? clamp(kf.zoom, 0.6, 3.5) : 1.0,
          rotationDeg: kfRoll,
          pitchDeg: kfPitch,
          orbitDeg: kfOrbit,
          fromOrbitDeg: kfFromOrbit,
          toOrbitDeg: kfToOrbit,
          hasExplicitKfOrbitField,
          tiltDeg: kfTilt,
          easing: kf.easing || effectiveEasing,
          cubicBezier: kf.cubicBezier,
          spring: kf.spring,
        };
      })
      .filter((k): k is NonNullable<typeof k> => Boolean(k))
      .sort((a, b) => a.t - b.t);

    if (sortedKfs.length > 0) {
      let carriedOrbitEnd: number | undefined;
      for (let k = 0; k < sortedKfs.length; k++) {
        const curK = sortedKfs[k];
        if (!curK.hasExplicitKfOrbitField && carriedOrbitEnd !== undefined) {
          curK.orbitDeg = carriedOrbitEnd;
        }
        if (curK.toOrbitDeg !== undefined) {
          carriedOrbitEnd = curK.toOrbitDeg;
        } else if (curK.hasExplicitKfOrbitField) {
          carriedOrbitEnd = curK.orbitDeg;
        }
      }
      const pNorm = clamp(sceneProgress, 0, 1);
      let kfA = sortedKfs[0];
      let kfB = sortedKfs[sortedKfs.length - 1];
      let isAtEndBoundary = false;
      let segIdx = 0;
      if (pNorm <= kfA.t) {
        kfB = kfA;
        segIdx = 0;
      } else if (pNorm >= kfB.t) {
        kfA = kfB;
        isAtEndBoundary = true;
        segIdx = sortedKfs.length - 1;
      } else {
        for (let k = 0; k < sortedKfs.length - 1; k++) {
          if (pNorm >= sortedKfs[k].t && pNorm <= sortedKfs[k + 1].t) {
            kfA = sortedKfs[k];
            kfB = sortedKfs[k + 1];
            segIdx = k;
            break;
          }
        }
      }
      const segSpan = Math.max(0.0001, kfB.t - kfA.t);
      const localU = kfA === kfB ? 0 : clamp((pNorm - kfA.t) / segSpan, 0, 1);
      const hasCustomSegEasing =
        Boolean(kfB.cubicBezier || kfA.cubicBezier || kfB.spring || kfA.spring);
      const baseSegEased = evaluateCameraSegmentEasing(
        localU,
        kfB,
        kfA,
        (u, e) => evaluateBlueprintEasing(u, (e as BlueprintMotionEasing) || effectiveEasing),
      );
      const segEased =
        !hasCustomSegEasing && cameraSmoothing > 0 && sortedKfs.length === 2
          ? clamp(
              baseSegEased * (1 - cameraSmoothing) +
                evaluateCriticallyDampedStep(localU, cameraSmoothing) * cameraSmoothing,
              0,
              1,
            )
          : baseSegEased;
      const smoothField = (
        getter: (k: typeof kfA) => number,
        linVal: number,
      ): number => {
        if (cameraSmoothing <= 0 || kfA === kfB || sortedKfs.length < 3) return linVal;
        const p0 = getter(sortedKfs[Math.max(0, segIdx - 1)]);
        const p1 = getter(kfA);
        const p2 = getter(kfB);
        const p3 = getter(sortedKfs[Math.min(sortedKfs.length - 1, segIdx + 2)]);
        const splineVal = evalCatmullRomSegment(p0, p1, p2, p3, localU);
        return linVal * (1 - cameraSmoothing) + splineVal * cameraSmoothing;
      };
      const curX = clamp(smoothField((k) => k.x, kfA.x + (kfB.x - kfA.x) * segEased), 0, 100);
      const curY = clamp(smoothField((k) => k.y, kfA.y + (kfB.y - kfA.y) * segEased), 0, 100);
      const curLookTargetX = clamp(
        smoothField((k) => k.lookTargetX, kfA.lookTargetX + (kfB.lookTargetX - kfA.lookTargetX) * segEased),
        0,
        100,
      );
      const curLookTargetY = clamp(
        smoothField((k) => k.lookTargetY, kfA.lookTargetY + (kfB.lookTargetY - kfA.lookTargetY) * segEased),
        0,
        100,
      );
      const useBlendedLookTarget = kfA.hasDistinctLookTarget || kfB.hasDistinctLookTarget;
      const focusCenterX = useBlendedLookTarget ? curX * 0.6 + curLookTargetX * 0.4 : curX;
      const focusCenterY = useBlendedLookTarget ? curY * 0.6 + curLookTargetY * 0.4 : curY;
      const stageScale = clamp(
        smoothField((k) => k.zoom, kfA.zoom + (kfB.zoom - kfA.zoom) * segEased),
        0.6,
        3.5,
      );
      const rotDeg = clamp(
        smoothField(
          (k) => k.rotationDeg,
          kfA.rotationDeg + (kfB.rotationDeg - kfA.rotationDeg) * segEased,
        ),
        -18,
        18,
      );
      const curPitchDeg = clamp(
        smoothField(
          (k) => k.pitchDeg,
          kfA.pitchDeg + (kfB.pitchDeg - kfA.pitchDeg) * segEased,
        ),
        -45,
        60,
      );
      const segStartOrbit =
        isAtEndBoundary && kfB.toOrbitDeg !== undefined
          ? kfB.toOrbitDeg
          : (kfA.fromOrbitDeg ?? kfA.orbitDeg);
      const segEndOrbit =
        kfB.toOrbitDeg ??
        (!kfB.hasExplicitKfOrbitField && kfA.toOrbitDeg !== undefined ? kfA.toOrbitDeg : undefined) ??
        (kfA.toOrbitDeg !== undefined && kfA === kfB ? kfA.toOrbitDeg : undefined) ??
        (kfA.fromOrbitDeg !== undefined && !kfB.hasExplicitKfOrbitField && kfB.toOrbitDeg === undefined
          ? kfA.fromOrbitDeg + 360
          : kfB.orbitDeg);
      const curOrbitDeg = clamp(segStartOrbit + (segEndOrbit - segStartOrbit) * segEased, -360, 360);
      const curTiltDeg = clamp(
        smoothField(
          (k) => k.tiltDeg,
          kfA.tiltDeg + (kfB.tiltDeg - kfA.tiltDeg) * segEased,
        ),
        -30,
        30,
      );
      const velDx = (kfA.x - kfB.x) * 0.04 + (segEndOrbit - segStartOrbit) * 0.03;
      const velDy = (kfA.y - kfB.y) * 0.04 + (kfB.tiltDeg - kfA.tiltDeg) * 0.03;
      const velMag = Math.min(1, Math.hypot(velDx, velDy) + Math.abs(kfB.zoom - kfA.zoom) * 0.85);
      const fx25d = build25dCameraFx(curOrbitDeg, curTiltDeg, curPitchDeg, rotDeg, velDx || 1, velDy, velMag);

      const hasExplicitMove = Boolean(shot.cameraMove || camObj?.cameraMove || camObj?.move);
      const kfDriftX = hasExplicitMove ? driftX : 0;
      const kfDriftY = hasExplicitMove ? driftY : 0;
      const kfDriftRollRad = hasExplicitMove ? driftRollRad - handheldRollRad : 0;
      const rotationRad =
        (rotDeg * Math.PI) / 180 + (Math.abs(rotDeg) > 0.01 ? 0 : kfDriftRollRad) + handheldRollRad;
      const rotBgPad = computeRotationSafeBgPad(width, height, rotationRad);
      const upperFocusBlend =
        stageScale >= 1.25 && focusCenterY <= 48 && shot.hideHud !== true
          ? clamp((stageScale - 1.2) / 0.75, 0, 1)
          : 0;
      const targetScreenYPct = 50 - upperFocusBlend * (shot.hideCaption === true ? 4 : 8.5);
      const focusShiftX = ((50 - focusCenterX) / 100) * width * stageScale;
      const focusShiftY =
        ((targetScreenYPct - 50) / 100) * height +
        ((50 - focusCenterY) / 100) * height * stageScale -
        fx25d.tiltParallaxY * upperFocusBlend * 0.65;
      const hasDutchZoomTilt =
        stageScale >= 1.18 &&
        (angle === 'dutch_tilt' || Math.abs(rotDeg) >= 4) &&
        shot.hideCaption !== true;
      const pivotX = width * 0.5;
      const pivotY = hasDutchZoomTilt ? height * 0.68 : height * 0.5;
      const maxPanX = width * Math.max(0.45, 0.58 * stageScale);
      const maxPanY = height * Math.max(0.45, 0.62 * stageScale);
      const offsetX = clamp(focusShiftX + kfDriftX + strikeShakeX, -maxPanX, maxPanX);
      const dutchCaptionSafeLiftY = hasDutchZoomTilt
        ? -Math.min(height * 0.11, height * (stageScale - 1.0) * 0.28 + Math.abs(rotDeg) * 1.1)
        : 0;
      const offsetY = clamp(focusShiftY + kfDriftY + dutchCaptionSafeLiftY + strikeShakeY, -maxPanY, maxPanY);
      const unifiedCornerPad = computeCameraSafeBgPad({
        width,
        height,
        pivotX,
        pivotY,
        offsetX,
        offsetY,
        rotationRad,
        perspectiveSkewX: fx25d.perspectiveSkewX,
        orbitParallaxX: fx25d.orbitParallaxX,
        tiltParallaxY: fx25d.tiltParallaxY,
        horizonShiftPx: fx25d.horizonShiftPx,
        pitchDeg: fx25d.pitchDeg,
      });
      const bgScale = Math.max(
        1.04 * rotBgPad * fx25d.orbitBgPad,
        stageScale * rotBgPad * fx25d.orbitBgPad,
        unifiedCornerPad,
      );

      const rawBaseDof =
        (shot.depthOfField && typeof shot.depthOfField === 'object' ? shot.depthOfField : undefined) ??
        (camObj?.depthOfField && typeof camObj.depthOfField === 'object' ? camObj.depthOfField : undefined);
      const rackFocus = hasCameraRigAddon(handheldSpec, rawKeyframes)
        ? evaluateCameraRackFocus(
            rawKeyframes,
            sceneProgress,
            (u, e) => evaluateBlueprintEasing(u, (e as BlueprintMotionEasing) || effectiveEasing),
            {
              focalY: (rawBaseDof as { focalY?: number } | undefined)?.focalY ?? camObj?.focalY ?? camObj?.focusY,
              blurAmount: (rawBaseDof as { blurAmount?: number } | undefined)?.blurAmount ?? camObj?.blurAmount,
            },
          )
        : null;

      return maybeApplyCarryFromPrevShot({
        bgScale,
        stageScale: Math.max(0.6, stageScale),
        pivotX,
        pivotY,
        offsetX,
        offsetY,
        rotationRad,
        verticalShiftY: 0,
        subjectScaleMultiplier: stageScale < 1 ? clamp(stageScale, 0.68, 1.0) : 1.0,
        parallaxBoost: depthMetrics.stageParallax,
        fgParallaxMultiplier: depthMetrics.fgParallax,
        depthHazeAlpha: depthMetrics.depthHazeAlpha,
        cameraAngle: angle,
        isOverShoulder: angle === 'over_shoulder',
        isLowAngle: angle === 'low_angle' || angle === 'low_angle_hero',
        isCloseUp: angle === 'close_up' || stageScale >= 1.2,
        hasCameraKeyframes: true,
        targetX: curLookTargetX,
        targetY: curLookTargetY,
        ...(rackFocus ? { dofFocalY: rackFocus.focalY, dofBlurAmount: rackFocus.blurAmount } : {}),
        ...fx25d,
      });
    }
  }

  // Unrestricted creative cameraMatrix override (zero creative ceiling while keeping background gutter-safe)
  const cm = shot.customOverride?.cameraMatrix;
  if (cm && typeof cm === 'object') {
    const scaleFrom = typeof cm.scaleFrom === 'number' && Number.isFinite(cm.scaleFrom) ? clamp(cm.scaleFrom, 0.75, 2.2) : 1.0;
    const scaleTo = typeof cm.scaleTo === 'number' && Number.isFinite(cm.scaleTo) ? clamp(cm.scaleTo, 0.75, 2.2) : scaleFrom;
    const stageScale = clamp(scaleFrom + (scaleTo - scaleFrom) * eased, 0.75, 2.2);
    const rotFrom = typeof cm.rotateDegFrom === 'number' && Number.isFinite(cm.rotateDegFrom) ? clamp(cm.rotateDegFrom, -25, 25) : baseShotRollDeg;
    const rotTo = typeof cm.rotateDegTo === 'number' && Number.isFinite(cm.rotateDegTo) ? clamp(cm.rotateDegTo, -25, 25) : rotFrom;
    const activeRoll = rotFrom + (rotTo - rotFrom) * eased;
    const rotationRad = (activeRoll * Math.PI) / 180;
    const rotBgPad = computeRotationSafeBgPad(width, height, rotationRad);
    const bgScale = Math.max(1.04 * rotBgPad, stageScale * rotBgPad);
    const pivotX = width * clamp(cm.pivotXNorm ?? 0.5, 0.1, 0.9);
    const pivotY = height * clamp(cm.pivotYNorm ?? 0.5, 0.1, 0.9);
    const panXFrom = (cm.panXFrom ?? 0) * width;
    const panXTo = (cm.panXTo ?? cm.panXFrom ?? 0) * width;
    const panYFrom = (cm.panYFrom ?? 0) * height;
    const panYTo = (cm.panYTo ?? cm.panYFrom ?? 0) * height;
    const offsetX = clamp(panXFrom + (panXTo - panXFrom) * eased, -width * 0.35, width * 0.35);
    const offsetY = clamp(panYFrom + (panYTo - panYFrom) * eased, -height * 0.35, height * 0.35);

    const activeOrbit = hasOrbitSweep
      ? resolvedFromOrbitDeg + (resolvedToOrbitDeg - resolvedFromOrbitDeg) * eased
      : baseShotOrbitDeg;
    const fx25d = build25dCameraFx(
      activeOrbit,
      baseShotTiltDeg,
      baseShotPitchDeg,
      activeRoll,
      (panXTo - panXFrom) || 1,
      panYTo - panYFrom,
      Math.min(1, Math.hypot(panXTo - panXFrom, panYTo - panYFrom) / Math.max(1, width * 0.15) + Math.abs(scaleTo - scaleFrom)),
    );
    const unifiedCornerPad = computeCameraSafeBgPad({
      width,
      height,
      pivotX,
      pivotY,
      offsetX,
      offsetY,
      rotationRad,
      perspectiveSkewX: fx25d.perspectiveSkewX,
      orbitParallaxX: fx25d.orbitParallaxX,
      tiltParallaxY: fx25d.tiltParallaxY,
      horizonShiftPx: fx25d.horizonShiftPx,
      pitchDeg: fx25d.pitchDeg,
    });
    const paddedBgScale = Math.max(bgScale, bgScale * fx25d.orbitBgPad, unifiedCornerPad);

    return maybeApplyCarryFromPrevShot({
      bgScale: paddedBgScale,
      stageScale: Math.max(0.85, stageScale),
      pivotX,
      pivotY,
      offsetX,
      offsetY,
      rotationRad,
      verticalShiftY: 0,
      subjectScaleMultiplier: stageScale < 1 ? clamp(stageScale, 0.78, 1.0) : 1.0,
      parallaxBoost: depthMetrics.stageParallax,
      fgParallaxMultiplier: depthMetrics.fgParallax,
      depthHazeAlpha: depthMetrics.depthHazeAlpha,
      cameraAngle: angle,
      isOverShoulder: angle === 'over_shoulder',
      isLowAngle: angle === 'low_angle' || angle === 'low_angle_hero',
      isCloseUp: angle === 'close_up' || stageScale >= 1.2,
      targetX,
      targetY,
      ...fx25d,
    });
  }

  // 1. Base cameraMove delta (preserves exact legacy v4 motion when no angle/zoom is set)
  let moveScale = 1.0;
  let moveOffsetX = 0;
  let moveOffsetY = 0;

  if (move === 'static_crisp' || move === 'static') {
    moveScale = 1.0;
  } else if (move === 'zoom_out' || move === 'zoom_out_reveal') {
    moveScale = 1.22 - eased * 0.20;
  } else if (move === 'zoom_in' || move === 'dolly_in' || move === 'push_in') {
    moveScale = 1.0 + eased * 0.22;
  } else if (move === 'pan_left') {
    moveScale = 1.16;
    moveOffsetX = (0.5 - eased) * width * 0.125 * depthMetrics.stageParallax;
  } else if (move === 'pan_right' || move === 'executive_pan') {
    moveScale = 1.16;
    moveOffsetX = (eased - 0.5) * width * 0.125 * depthMetrics.stageParallax;
  } else if (move === 'parallax_glide') {
    const glideArc = Math.sin(eased * Math.PI);
    moveScale = 1.11 + eased * 0.08 + glideArc * 0.015;
    moveOffsetX = (eased - 0.5) * width * 0.092 * depthMetrics.stageParallax;
    moveOffsetY =
      (0.5 - eased) * height * 0.052 * depthMetrics.stageParallax -
      glideArc * height * 0.012 * depthMetrics.stageParallax;
  } else if (move === 'beat_pulse' || move === 'kinetic_push') {
    moveScale = 1.04 + eased * 0.14 + pulse * 0.048;
  } else if (move === 'orbit360' || move === 'orbit_360' || move === '360_orbit') {
    moveScale = 1.10 + Math.sin(eased * Math.PI) * 0.07;
  } else {
    moveScale = 1.0 + eased * 0.18;
  }

  // 2. Angle preset modifiers
  let angleZoom = 1.0;
  let subjectScaleMultiplier = 1.0;
  let verticalShiftY = 0;
  let parallaxBoost = depthMetrics.stageParallax;

  if (angle === 'wide') {
    angleZoom = 0.90;
    subjectScaleMultiplier = 0.88;
    parallaxBoost *= 0.82;
  } else if (angle === 'close_up') {
    angleZoom = 1.24;
    verticalShiftY = isPortrait ? -height * 0.024 : -height * 0.032;
    parallaxBoost *= 1.22;
  } else if (angle === 'low_angle') {
    angleZoom = 1.10;
    verticalShiftY = isPortrait ? height * 0.032 : height * 0.038;
    parallaxBoost *= 1.25;
  } else if (angle === 'low_angle_hero') {
    angleZoom = 1.14;
    subjectScaleMultiplier = 1.12;
    verticalShiftY = isPortrait ? height * 0.048 : height * 0.052;
    parallaxBoost *= 1.32;
  } else if (angle === 'top_bird_eye') {
    angleZoom = 0.90;
    subjectScaleMultiplier = 0.84;
    verticalShiftY = isPortrait ? -height * 0.048 : -height * 0.055;
    parallaxBoost *= 1.32;
  } else if (angle === 'high_angle') {
    angleZoom = 1.02;
    subjectScaleMultiplier = 0.93;
    verticalShiftY = isPortrait ? -height * 0.032 : -height * 0.038;
    parallaxBoost *= 1.22;
  } else if (angle === 'dutch_tilt') {
    angleZoom = 1.08;
    parallaxBoost *= 1.15;
  } else if (angle === 'orbit360') {
    angleZoom = 1.06;
    parallaxBoost *= 1.32;
  } else if (angle === 'over_shoulder') {
    angleZoom = 1.12;
    verticalShiftY = -height * 0.012;
    parallaxBoost *= 1.18;
  } else if (angle === 'eye_level') {
    angleZoom = 1.0;
  }

  // Explicit cameraZoom overrides the angle's default zoom cleanly (unified [0.6, 3.5] bounds)
  const targetZoom = clampedZoom !== undefined ? clampedZoom : angleZoom;
  if (targetZoom < 1.0) {
    subjectScaleMultiplier = Math.min(subjectScaleMultiplier, clamp(targetZoom, 0.6, 1.0));
  }

  // Smart Speaker Auto-Zoom & Framing (multi-character dialogue shots without explicit cameraKeyframes/cameraMatrix)
  const hasExplicitSideFocus = focus === 'left' || focus === 'right' || focus === 'prop';
  const speakerFocusAdj = computeSpeakerAutoFocusAdjustment({
    width,
    height,
    autoFocusSpeaker: shot.autoFocusSpeaker,
    autoFocusDamping,
    hasManualCameraOverride: hasExplicitSideFocus && shot.autoFocusSpeaker !== true,
    speakerAutoFocus,
  });

  const effectiveSpeakerZoomMul =
    speakerFocusAdj.active && targetZoom >= 1.25
      ? 1 + (speakerFocusAdj.zoomMultiplier - 1) * 0.45
      : speakerFocusAdj.zoomMultiplier;

  const rawStageScale = clamp(moveScale * Math.max(1.0, targetZoom) * effectiveSpeakerZoomMul, 1.0, 3.5);

  // 3. Focal pivot anchored safely to targetX/targetY or focusTarget
  let pivotX = width * (targetX !== 50 ? targetX / 100 : 0.5);
  let pivotY = height * (targetY !== 65 ? clamp(targetY / 100, 0.25, 0.85) : 0.52);
  if (focus === 'left') {
    pivotX = width * (isPortrait ? 0.34 : 0.30);
    pivotY = height * (isPortrait ? 0.58 : 0.56);
  } else if (focus === 'right') {
    pivotX = width * (isPortrait ? 0.66 : 0.70);
    pivotY = height * (isPortrait ? 0.58 : 0.56);
  } else if (focus === 'prop') {
    pivotX = width * 0.5;
    pivotY = height * (isPortrait ? 0.37 : 0.44);
  } else if (angle === 'close_up') {
    pivotY = height * (isPortrait ? 0.56 : 0.52);
  } else if (angle === 'low_angle' || angle === 'low_angle_hero') {
    pivotY = height * (isPortrait ? 0.72 : 0.74);
  } else if (angle === 'top_bird_eye') {
    pivotY = height * (isPortrait ? 0.44 : 0.46);
  } else if (angle === 'high_angle') {
    pivotY = height * (isPortrait ? 0.47 : 0.48);
  }
  // When zoomed + Dutch-tilted, bias pivot lower so character legs stay clear above bottom caption pill
  if (targetZoom >= 1.18 && Math.abs(baseShotRollDeg) >= 5 && shot.hideCaption !== true) {
    pivotY = Math.max(pivotY, height * 0.62);
  }

  // 4. Orbit, pitch & Dutch roll progression
  const activeOrbitDeg = hasOrbitSweep
    ? resolvedFromOrbitDeg + (resolvedToOrbitDeg - resolvedFromOrbitDeg) * eased
    : Math.abs(baseShotOrbitDeg) > 0.01
      ? baseShotOrbitDeg * (0.35 + 0.65 * eased)
      : 0;
  const activeTiltDeg =
    Math.abs(baseShotTiltDeg) > 0.01 ? baseShotTiltDeg * (0.35 + 0.65 * eased) : 0;
  const activePitchDeg = baseShotPitchDeg;
  const activeRollDeg = baseShotRollDeg;
  const rollRad = (activeRollDeg * Math.PI) / 180 + (Math.abs(activeRollDeg) > 0.01 ? 0 : driftRollRad);
  const rotBgPad = computeRotationSafeBgPad(width, height, rollRad);

  const moveVelX =
    move === 'pan_left'
      ? -1
      : move === 'pan_right' || move === 'executive_pan' || move === 'parallax_glide'
        ? 1
        : hasOrbitSweep
          ? Math.sign(resolvedToOrbitDeg - resolvedFromOrbitDeg || 1)
          : baseShotOrbitDeg !== 0
            ? Math.sign(baseShotOrbitDeg)
            : 1;
  const moveVelY = move === 'parallax_glide' ? -0.45 : baseShotTiltDeg !== 0 ? Math.sign(baseShotTiltDeg) * 0.5 : 0;
  const orbitMotionFactor = Math.min(1.5, Math.abs(hasOrbitSweep ? resolvedToOrbitDeg - resolvedFromOrbitDeg : baseShotOrbitDeg) / 45);
  const moveVelMag = isStaticCamera
    ? Math.min(1, (Math.abs(baseShotOrbitDeg) + Math.abs(baseShotTiltDeg)) / 30)
    : clamp(0.45 + orbitMotionFactor + (move.includes('pan') || move.includes('zoom') || move.includes('dolly') || move.includes('orbit') ? 0.45 : 0.15), 0, 1);
  const fx25d = build25dCameraFx(activeOrbitDeg, activeTiltDeg, activePitchDeg, activeRollDeg, moveVelX, moveVelY, moveVelMag);

  const speakerPanBgPad = speakerFocusAdj.active
    ? 1 + (Math.abs(speakerFocusAdj.panOffsetX) / Math.max(1, width)) * 2.45
    : 1;
  const orbitEdgePad = 1 + (Math.abs(fx25d.orbitParallaxX) / Math.max(1, width)) * 2.1;
  const isPureStaticBg =
    isStaticCamera &&
    !speakerFocusAdj.active &&
    Math.abs(targetZoom - 1) < 0.005 &&
    Math.abs(activeOrbitDeg) < 0.01 &&
    Math.abs(activeTiltDeg) < 0.01 &&
    Math.abs(activeRollDeg) < 0.01 &&
    Math.abs(targetX - 50) < 0.5 &&
    Math.abs(driftX) < 0.5 &&
    Math.abs(driftY) < 0.5 &&
    Math.abs(driftRollRad) < 0.001;
  let bgScale = Math.max(isPureStaticBg ? 1.0 : 1.04, rawStageScale, speakerPanBgPad, orbitEdgePad);

  // If custom targetX/targetY deviates from center during orbit360/angle framing, apply a subtle focal pull
  const targetOffsetX = targetX !== 50 ? ((50 - targetX) / 100) * width * 0.28 : 0;

  // Compute safe pan offset, then clamp pan_left / pan_right / orbit360 so active subjects remain inside safe margins
  const rawPanMaxX = Math.max(width * 0.08, (bgScale - 1) * width * 0.42);
  const rawPanMaxY = Math.max(height * 0.08, (bgScale - 1) * height * 0.42);
  let offsetX = clamp(moveOffsetX + speakerFocusAdj.panOffsetX + targetOffsetX + driftX + strikeShakeX, -rawPanMaxX, rawPanMaxX);
  const offsetY = clamp(moveOffsetY + verticalShiftY + driftY + strikeShakeY, -rawPanMaxY, rawPanMaxY);

  const isPanOrOrbit =
    move === 'pan_left' ||
    move === 'pan_right' ||
    move === 'executive_pan' ||
    move === 'parallax_glide' ||
    hasOrbitSweep ||
    Math.abs(activeOrbitDeg) > 0.01;
  if (isPanOrOrbit) {
    const safeMinScreenX = width * 0.14;
    const safeMaxScreenX = width * 0.86;
    const subjStageXs: number[] = [];
    const toNumX = (v: unknown): number | undefined => {
      if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
      return Math.abs(v) > 1.5 ? v / width : v;
    };
    if (Array.isArray(shot.characters)) {
      for (let ci = 0; ci < shot.characters.length; ci++) {
        const ch = shot.characters[ci];
        if (!ch) continue;
        const fx = toNumX(ch.fromX ?? ch.motionPath?.fromX);
        const tx = toNumX(ch.toX ?? ch.motionPath?.toX);
        let normX: number;
        if (fx !== undefined && tx !== undefined) {
          normX = fx + (tx - fx) * eased;
        } else if (typeof ch.x === 'number' && Number.isFinite(ch.x)) {
          normX = Math.abs(ch.x) > 1.5 ? ch.x / width : ch.x;
        } else {
          normX = ch.position === 'left' ? 0.28 : ch.position === 'right' ? 0.72 : 0.5;
        }
        subjStageXs.push(clamp(normX, 0.08, 0.92) * width);
      }
    }
    if (Array.isArray(shot.props)) {
      for (let pi = 0; pi < shot.props.length; pi++) {
        const pr = shot.props[pi];
        if (!pr) continue;
        const pRec = pr as unknown as Record<string, unknown>;
        if (String(pRec.layer || '') === 'background') continue;
        const pTypeStr = String(pr.type || '').toLowerCase();
        const isActiveMovingOrAnimal =
          Boolean(pRec.species) ||
          pr.fromX !== undefined ||
          pr.toX !== undefined ||
          pr.motionPath !== undefined ||
          pTypeStr === 'horse' ||
          pTypeStr === 'bird' ||
          pTypeStr === 'car' ||
          pTypeStr === 'suv' ||
          pTypeStr === 'bike' ||
          pTypeStr === 'bus' ||
          pTypeStr === 'train' ||
          typeof pr.x === 'number';
        if (!isActiveMovingOrAnimal) continue;
        const fx = toNumX(pr.fromX ?? pr.motionPath?.fromX);
        const tx = toNumX(pr.toX ?? pr.motionPath?.toX);
        let normX: number;
        if (fx !== undefined && tx !== undefined) {
          normX = fx + (tx - fx) * eased;
        } else if (typeof pr.x === 'number' && Number.isFinite(pr.x)) {
          normX = Math.abs(pr.x) > 1.5 ? pr.x / width : pr.x;
        } else if (pr.position === 'left' || pr.position === 'top_left') {
          normX = 0.26;
        } else if (pr.position === 'right' || pr.position === 'top_right') {
          normX = 0.74;
        } else {
          continue;
        }
        subjStageXs.push(clamp(normX, 0.08, 0.92) * width);
      }
    }
    if (subjStageXs.length > 0) {
      let minAllowedOffsetX = -rawPanMaxX;
      let maxAllowedOffsetX = rawPanMaxX;
      for (const sx of subjStageXs) {
        const baseScreenNoOffset = pivotX + fx25d.orbitParallaxX + (sx - pivotX) * rawStageScale;
        minAllowedOffsetX = Math.max(minAllowedOffsetX, safeMinScreenX - baseScreenNoOffset);
        maxAllowedOffsetX = Math.min(maxAllowedOffsetX, safeMaxScreenX - baseScreenNoOffset);
      }
      if (minAllowedOffsetX <= maxAllowedOffsetX) {
        offsetX = clamp(offsetX, minAllowedOffsetX, maxAllowedOffsetX);
      } else {
        // Wide crowd fallback: keep crowd centroid comfortably centered inside viewport
        const avgSx = subjStageXs.reduce((acc, v) => acc + v, 0) / subjStageXs.length;
        const avgScreen = pivotX + offsetX + fx25d.orbitParallaxX + (avgSx - pivotX) * rawStageScale;
        if (avgScreen < width * 0.24) offsetX += width * 0.24 - avgScreen;
        else if (avgScreen > width * 0.76) offsetX -= avgScreen - width * 0.76;
      }
    }
  }

  const unifiedCornerPad = computeCameraSafeBgPad({
    width,
    height,
    pivotX,
    pivotY,
    offsetX,
    offsetY,
    rotationRad: rollRad,
    perspectiveSkewX: fx25d.perspectiveSkewX,
    orbitParallaxX: fx25d.orbitParallaxX,
    tiltParallaxY: fx25d.tiltParallaxY,
    horizonShiftPx: fx25d.horizonShiftPx,
    pitchDeg: fx25d.pitchDeg,
  });
  const panMarginPad = 1 + Math.max(Math.abs(offsetX) / Math.max(1, width), Math.abs(offsetY) / Math.max(1, height)) * 2.15;
  bgScale = Math.max(bgScale, isPureStaticBg ? 1.0 : panMarginPad, unifiedCornerPad);
  const finalBgScale = Math.max(bgScale * rotBgPad, bgScale * rotBgPad * fx25d.orbitBgPad, unifiedCornerPad);

  return maybeApplyCarryFromPrevShot({
    bgScale: finalBgScale,
    stageScale: rawStageScale,
    pivotX,
    pivotY,
    offsetX,
    offsetY,
    rotationRad: rollRad,
    verticalShiftY,
    subjectScaleMultiplier,
    speakerAutoFocusActive: speakerFocusAdj.active,
    parallaxBoost,
    fgParallaxMultiplier: depthMetrics.fgParallax,
    depthHazeAlpha:
      typeof shot.depthHaze === 'number' && Number.isFinite(shot.depthHaze)
        ? clamp(shot.depthHaze, 0, 0.45)
        : depthMetrics.depthHazeAlpha,
    cameraAngle: angle,
    isOverShoulder: angle === 'over_shoulder',
    isLowAngle: angle === 'low_angle' || angle === 'low_angle_hero',
    isCloseUp: angle === 'close_up',
    targetX,
    targetY,
    ...fx25d,
  });
}

/**
 * Normalizes a `cameraKeyframes` `x` or `y` coordinate to percentage space (`0..100`).
 * - When `coordMode === 'percent'`, always treats input as `0..100` (so `x: 1` means `1%`).
 * - When `coordMode === 'normalized'`, always treats input as `0..1` fraction (`0.5` -> `50%`).
 * - When omitted, preserves legacy auto-heuristic (`0 < rawVal <= 1.0` -> `* 100`).
 */
export function resolveCameraKeyframeTargetPercent(
  rawVal: unknown,
  fallback = 50,
  coordMode?: 'percent' | 'normalized',
): number {
  if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) return fallback;
  if (coordMode === 'percent') return clamp(rawVal, 0, 100);
  if (coordMode === 'normalized') return clamp(rawVal * 100, 0, 100);
  if (rawVal > 0 && rawVal <= 1.0) {
    return clamp(rawVal * 100, 0, 100);
  }
  return clamp(rawVal, 0, 100);
}

/**
 * Post-solve framing guardrail for high-zoom close-up shots (`stageScale >= 1.35`, such as
 * awakening / glowing-eyes shots): ensures the focal character's head, brow, and eyes stay
 * clearly framed in the upper/mid viewport (`~36%–48%` vertical band) rather than dipping low
 * near the bottom edge or clipping above the top margin when auto-scale shifts actual head height.
 */
export function refineCloseUpCameraFrameForSubjectHead(params: {
  frame: CinematicCameraFrame;
  width: number;
  height: number;
  headCenterX: number;
  headTopY: number;
  charScale: number;
  hideCaption?: boolean;
  hideHud?: boolean;
}): { frame: CinematicCameraFrame; adjusted: boolean } {
  const { frame, width, height, headCenterX, headTopY, charScale, hideCaption, hideHud } = params;
  if (frame.stageScale < 1.35) {
    return { frame, adjusted: false };
  }
  const s = frame.stageScale;
  const cosR = Math.cos(frame.rotationRad);
  const sinR = Math.sin(frame.rotationRad);
  const projectY = (sx: number, sy: number, testOffsetY: number) => {
    const rawDx = (sx - frame.pivotX) * s;
    const rawDy = (sy - frame.pivotY) * s;
    const skewedDx = rawDx + (frame.perspectiveSkewX || 0) * rawDy;
    return frame.pivotY + testOffsetY + (frame.tiltParallaxY || 0) + skewedDx * sinR + rawDy * cosR;
  };
  const eyeLineStageY = headTopY + Math.max(16, 26 * charScale);
  const curScreenHeadTopY = projectY(headCenterX, headTopY, frame.offsetY);
  const curScreenEyeY = projectY(headCenterX, eyeLineStageY, frame.offsetY);

  const minCrownY = height * (hideHud ? 0.05 : 0.11);
  const maxEyeY = height * (hideHud || hideCaption ? 0.56 : 0.49);
  const idealEyeY = height * (hideHud || hideCaption ? 0.44 : 0.40);

  let deltaY = 0;
  if (curScreenEyeY > maxEyeY) {
    // Eyes dipped too low toward bottom edge — lift camera framing cleanly into upper/mid viewport
    deltaY = idealEyeY - curScreenEyeY;
    // Never push the crown above the top safe ceiling
    if (curScreenHeadTopY + deltaY < minCrownY) {
      deltaY = Math.min(0, minCrownY - curScreenHeadTopY);
    }
  } else if (curScreenHeadTopY < minCrownY && curScreenEyeY < idealEyeY) {
    // Head clipped too high above top margin — bring crown cleanly back into upper viewport
    deltaY = Math.min(minCrownY - curScreenHeadTopY, maxEyeY - curScreenEyeY);
  }

  // Smoothstep ramp across stageScale [1.35..1.45] prevents single-frame vertical camera snapping
  const closeUpBlendT = clamp((s - 1.35) / 0.10, 0, 1);
  deltaY *= closeUpBlendT * closeUpBlendT * (3 - 2 * closeUpBlendT);

  if (Math.abs(deltaY) < 1.5) {
    return { frame, adjusted: false };
  }

  const maxPanY = height * Math.max(0.55, 0.72 * s);
  const nextOffsetY = clamp(frame.offsetY + deltaY, -maxPanY, maxPanY);
  const nextBgScale = Math.max(
    frame.bgScale,
    computeCameraSafeBgPad({
      width,
      height,
      pivotX: frame.pivotX,
      pivotY: frame.pivotY,
      offsetX: frame.offsetX,
      offsetY: nextOffsetY,
      rotationRad: frame.rotationRad,
      perspectiveSkewX: frame.perspectiveSkewX,
      orbitParallaxX: frame.orbitParallaxX,
      tiltParallaxY: frame.tiltParallaxY,
      horizonShiftPx: frame.horizonShiftPx,
      pitchDeg: frame.pitchDeg,
    }),
  );

  return {
    frame: {
      ...frame,
      offsetY: nextOffsetY,
      bgScale: nextBgScale,
    },
    adjusted: true,
  };
}

/**
 * Applies the computed cinematic camera transform around the focal pivot,
 * including 2.5D orbit/tilt parallax & perspective skew scaled cleanly by `depthFactor`
 * (`0.42` for backdrop, `1.0` for character stage).
 */
export function applyCinematicCameraTransform(
  ctx: CanvasRenderingContext2D,
  frame: CinematicCameraFrame,
  scaleOverride?: number,
  depthFactor = 1.0,
): void {
  const s = scaleOverride ?? frame.stageScale;
  const orbX = (frame.orbitParallaxX || 0) * depthFactor;
  const tltY = (frame.tiltParallaxY || 0) * depthFactor;
  const skewX = (frame.perspectiveSkewX || 0) * depthFactor;
  const pitchOffsetY = (frame.horizonShiftPx || 0) * (1 - depthFactor) * 0.45;
  const pitchScaleY = 1 + clamp(-(frame.pitchDeg || 0) / 220, -0.08, 0.08) * depthFactor;
  ctx.translate(frame.pivotX + frame.offsetX + orbX, frame.pivotY + frame.offsetY + tltY + pitchOffsetY);
  if (Math.abs(frame.rotationRad) > 0.0001) {
    ctx.rotate(frame.rotationRad);
  }
  if (Math.abs(skewX) > 0.0005) {
    ctx.transform(1, 0, skewX, 1, 0, 0);
  }
  ctx.scale(s, s * pitchScaleY);
  ctx.translate(-frame.pivotX, -frame.pivotY);
}

/**
 * Resolves the character rim-light tint and daylight flag for the active `lightingMood`.
 * When `lightingMood` is omitted or `'auto'`, returns the background's intrinsic lighting unchanged.
 */
export function resolveLightingMood(
  mood: BlueprintLightingMood | undefined,
  intrinsicRim: string,
  isIntrinsicDaylight: boolean,
): ResolvedLightingMood {
  const resolved: BlueprintLightingMood = mood || 'auto';
  switch (resolved) {
    case 'daylight':
      return { mood: 'daylight', rimColor: '#FEF3C7', isDaylight: true };
    case 'golden_hour':
      return { mood: 'golden_hour', rimColor: '#FBBF24', isDaylight: true };
    case 'dramatic_night':
      return { mood: 'dramatic_night', rimColor: '#93C5FD', isDaylight: false };
    case 'neon':
      return { mood: 'neon', rimColor: '#38BDF8', isDaylight: false };
    case 'divine_glow':
      return { mood: 'divine_glow', rimColor: '#FDE68A', isDaylight: false };
    case 'dramatic_rim':
      return { mood: 'dramatic_rim', rimColor: '#FDBA74', isDaylight: false };
    case 'auto':
    default:
      return { mood: 'auto', rimColor: intrinsicRim, isDaylight: isIntrinsicDaylight };
  }
}

/**
 * Draws non-destructive atmospheric light rays, color-temperature wash, and localized mood accents
 * behind foreground cards & captions without washing out background landmarks.
 */
export function drawLightingMoodAtmosphere(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  mood: BlueprintLightingMood | undefined;
  globalSec: number;
  accent: string;
  metallic: string;
}): void {
  const { ctx, width, height, mood, globalSec, accent, metallic } = params;
  if (!mood || mood === 'auto') return;

  ctx.save();

  if (mood === 'daylight') {
    // Crisp sunlit diagonal shaft from upper-left + airy skylight bounce
    const sunGrad = ctx.createRadialGradient(
      width * 0.14,
      height * 0.08,
      10,
      width * 0.14,
      height * 0.08,
      Math.max(width, height) * 0.72,
    );
    sunGrad.addColorStop(0, 'rgba(255, 251, 235, 0.28)');
    sunGrad.addColorStop(0.45, 'rgba(254, 243, 199, 0.12)');
    sunGrad.addColorStop(1, 'rgba(254, 243, 199, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, width, height);

    const sway = Math.sin(globalSec * 0.45) * width * 0.015;
    ctx.save();
    ctx.translate(width * 0.28 + sway, height * 0.34);
    ctx.rotate(Math.atan2(height * 0.78, width * 0.25));
    ctx.scale(Math.hypot(width * 0.25, height * 0.78) * 0.62, width * 0.22);
    const dayBeam = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1);
    dayBeam.addColorStop(0, 'rgba(255, 255, 245, 0.14)');
    dayBeam.addColorStop(0.5, 'rgba(255, 255, 245, 0.06)');
    dayBeam.addColorStop(1, 'rgba(255, 255, 245, 0)');
    ctx.fillStyle = dayBeam;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (mood === 'golden_hour') {
    // Warm sunset amber diagonal glow + low horizon warmth (keeps landmarks sharp)
    const warmGrad = ctx.createLinearGradient(0, 0, width * 0.85, height * 0.85);
    warmGrad.addColorStop(0, 'rgba(251, 146, 60, 0.22)');
    warmGrad.addColorStop(0.48, 'rgba(245, 158, 11, 0.14)');
    warmGrad.addColorStop(1, 'rgba(180, 83, 9, 0.09)');
    ctx.fillStyle = warmGrad;
    ctx.fillRect(0, 0, width, height);

    const sunOrb = ctx.createRadialGradient(
      width * 0.84,
      height * 0.18,
      8,
      width * 0.84,
      height * 0.18,
      Math.max(width, height) * 0.58,
    );
    sunOrb.addColorStop(0, 'rgba(254, 215, 170, 0.30)');
    sunOrb.addColorStop(0.45, 'rgba(251, 146, 60, 0.14)');
    sunOrb.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = sunOrb;
    ctx.fillRect(0, 0, width, height);

    // 2 soft feathered golden shafts
    const sway = Math.sin(globalSec * 0.4) * width * 0.012;
    for (let i = 0; i < 2; i++) {
      const rx = width * (0.68 + i * 0.18) + sway;
      ctx.save();
      ctx.translate(rx - width * 0.14, height * 0.34);
      ctx.rotate(Math.atan2(height * 0.78, -width * 0.39));
      ctx.scale(Math.hypot(width * 0.39, height * 0.78) * 0.62, width * 0.14);
      const goldBeam = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1);
      goldBeam.addColorStop(0, 'rgba(253, 230, 138, 0.13)');
      goldBeam.addColorStop(0.5, 'rgba(253, 230, 138, 0.05)');
      goldBeam.addColorStop(1, 'rgba(253, 230, 138, 0)');
      ctx.fillStyle = goldBeam;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (mood === 'dramatic_night') {
    // Cool deep midnight edge vignette + crisp diagonal moonlight beam
    const nightGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      Math.min(width, height) * 0.20,
      width * 0.5,
      height * 0.48,
      Math.max(width, height) * 0.78,
    );
    nightGrad.addColorStop(0, 'rgba(15, 23, 42, 0.08)');
    nightGrad.addColorStop(0.65, 'rgba(15, 23, 42, 0.24)');
    nightGrad.addColorStop(1, 'rgba(2, 6, 23, 0.44)');
    ctx.fillStyle = nightGrad;
    ctx.fillRect(0, 0, width, height);

    // Soft feathered elliptical moonlight glow falling from upper-right (zero hard polygon edges!)
    const moonR = Math.max(width, height) * 0.52;
    const moonGlow = ctx.createRadialGradient(
      width * 0.78,
      height * 0.16,
      moonR * 0.04,
      width * 0.66,
      height * 0.34,
      moonR,
    );
    moonGlow.addColorStop(0, 'rgba(147, 197, 253, 0.16)');
    moonGlow.addColorStop(0.52, 'rgba(96, 165, 250, 0.07)');
    moonGlow.addColorStop(1, 'rgba(59, 130, 246, 0)');
    ctx.fillStyle = moonGlow;
    ctx.fillRect(0, 0, width, height);
  } else if (mood === 'neon') {
    // Dual cyber cyan (left) & magenta (right) atmospheric bounce
    const leftCyan = ctx.createRadialGradient(
      width * 0.05,
      height * 0.38,
      8,
      width * 0.05,
      height * 0.38,
      width * 0.62,
    );
    leftCyan.addColorStop(0, 'rgba(34, 211, 238, 0.26)');
    leftCyan.addColorStop(0.55, 'rgba(56, 189, 248, 0.10)');
    leftCyan.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = leftCyan;
    ctx.fillRect(0, 0, width, height);

    const rightMag = ctx.createRadialGradient(
      width * 0.95,
      height * 0.42,
      8,
      width * 0.95,
      height * 0.42,
      width * 0.62,
    );
    rightMag.addColorStop(0, 'rgba(232, 121, 249, 0.25)');
    rightMag.addColorStop(0.55, 'rgba(192, 132, 252, 0.10)');
    rightMag.addColorStop(1, 'rgba(232, 121, 249, 0)');
    ctx.fillStyle = rightMag;
    ctx.fillRect(0, 0, width, height);
  } else if (mood === 'divine_glow') {
    // Sacred overhead golden halo + 3 soft temple light rays
    const breathe = 0.92 + Math.sin(globalSec * 1.4) * 0.08;
    const halo = ctx.createRadialGradient(
      width * 0.5,
      height * 0.12,
      10,
      width * 0.5,
      height * 0.18,
      Math.max(width, height) * 0.60 * breathe,
    );
    halo.addColorStop(0, 'rgba(254, 240, 138, 0.30)');
    halo.addColorStop(0.45, withAlpha(accent, 0.157));
    halo.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const rayAngles = [-0.26, 0, 0.26];
    for (let i = 0; i < rayAngles.length; i++) {
      const spread = rayAngles[i] + Math.sin(globalSec * 0.55 + i) * 0.018;
      const beamTopX = width * 0.5;
      const beamBotX = width * (0.5 + spread);
      const beamMidX = (beamTopX + beamBotX) * 0.5;
      const beamMidY = height * 0.36;
      const beamDx = beamBotX - beamTopX;
      const beamDy = height * 0.72;
      const beamLen = Math.hypot(beamDx, beamDy) * 0.58;
      const beamHalfW = width * 0.11;
      ctx.save();
      ctx.translate(beamMidX, beamMidY);
      ctx.rotate(Math.atan2(beamDy, beamDx));
      ctx.scale(beamLen, beamHalfW);
      const rayGrad = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1);
      rayGrad.addColorStop(0, withAlpha(metallic, 0.13));
      rayGrad.addColorStop(0.48, withAlpha(metallic, 0.05));
      rayGrad.addColorStop(1, withAlpha(metallic, 0));
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  ctx.restore();
}

export interface LightningStrikeState {
  cycleIdx: number;
  cyclePhase: number;
  flashEnv: number;
  shakeX: number;
  shakeY: number;
  isStrike: boolean;
}

/**
 * Shared deterministic double-flicker storm lightning envelope driving bolt bloom,
 * subtle full-frame screen flash, character electric rim spikes, and damped camera-shake jolts.
 */
export function computeLightningStrikeState(globalSec: number): LightningStrikeState {
  const safeSec = Number.isFinite(globalSec) ? Math.max(0, globalSec) : 0;
  const cycleLen = 3.2;
  const cycleIdx = Math.floor(safeSec / cycleLen);
  const cyclePhase = (safeSec % cycleLen) / cycleLen;
  // Dramatic double-flicker strike across phase 0.12..0.29 of each storm cycle
  let flashEnv = 0;
  if (cyclePhase > 0.12 && cyclePhase < 0.29) {
    const primary =
      cyclePhase < 0.21
        ? Math.sin(((cyclePhase - 0.12) / 0.09) * Math.PI) * (0.72 + 0.28 * Math.sin(cyclePhase * 165))
        : 0;
    const aftershock =
      cyclePhase > 0.205 && cyclePhase < 0.29
        ? Math.sin(((cyclePhase - 0.205) / 0.085) * Math.PI) * 0.78
        : 0;
    flashEnv = clamp(Math.max(primary, aftershock), 0, 1);
  }
  const isStrike = flashEnv > 0.08;
  // Damped 4-10px camera-shake jolt during active strike
  const joltAmp = isStrike ? (4 + 6 * flashEnv) * flashEnv : 0;
  const dirSign = detHash(cycleIdx * 13.7 + 3) > 0.5 ? 1 : -1;
  const shakeX = isStrike
    ? Math.sin(safeSec * 72 + cycleIdx * 1.9) * joltAmp * dirSign
    : 0;
  const shakeY = isStrike
    ? Math.cos(safeSec * 89 + cycleIdx * 3.1) * joltAmp * 0.72
    : 0;
  return { cycleIdx, cyclePhase, flashEnv, shakeX, shakeY, isStrike };
}

/**
 * Post-stage atmospheric lightning flash veil (strictly <= 0.30 alpha, additive screen pass)
 * illuminating both sky and subjects simultaneously during active strikes.
 */
export function drawLightningFlashOverlay(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  globalSec: number;
  glowIntensity?: number;
}): void {
  const { ctx, width, height, globalSec, glowIntensity = 1.0 } = params;
  const state = computeLightningStrikeState(globalSec);
  if (state.flashEnv <= 0.06) return;
  const glowMul = clamp(Number.isFinite(glowIntensity) ? glowIntensity : 1.0, 0.4, 1.8);
  const veilAlpha = Math.min(0.3, state.flashEnv * 0.22 * glowMul);
  const skyOriginX = width * (0.14 + detHash(state.cycleIdx * 17.3 + 5) * 0.72);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const radialFlash = ctx.createRadialGradient(
    skyOriginX,
    height * 0.08,
    Math.min(width, height) * 0.03,
    skyOriginX,
    height * 0.28,
    Math.max(width, height) * 0.92,
  );
  radialFlash.addColorStop(0, `rgba(224, 242, 254, ${Math.min(0.3, veilAlpha * 1.15).toFixed(3)})`);
  radialFlash.addColorStop(0.45, `rgba(125, 211, 252, ${(veilAlpha * 0.56).toFixed(3)})`);
  radialFlash.addColorStop(1, `rgba(14, 165, 233, ${(veilAlpha * 0.16).toFixed(3)})`);
  ctx.fillStyle = radialFlash;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

/**
 * Lightweight post-stage directional rim/mood wash rendered AFTER characters & props
 * (strictly beneath HUD/captions) so `lightingMood` unifies subjects and stage at 60 FPS
 * with zero `ctx.filter` cost.
 */
export function drawPostStageLightingMoodWash(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  mood: BlueprintLightingMood | undefined;
  globalSec: number;
  glowIntensity?: number;
  contrastPreserve?: boolean;
}): void {
  const {
    ctx,
    width,
    height,
    mood,
    globalSec,
    glowIntensity = 1.0,
    contrastPreserve = false,
  } = params;
  if (!mood || mood === 'auto') return;
  const rawGMul = clamp(Number.isFinite(glowIntensity) ? glowIntensity : 1.0, 0.45, 1.65);
  const gMul = contrastPreserve ? Math.min(rawGMul, 0.72) : rawGMul;

  ctx.save();
  if (mood === 'golden_hour') {
    const rim = ctx.createLinearGradient(width, 0, 0, height);
    rim.addColorStop(0, `rgba(251, 146, 60, ${Math.min(0.34, 0.21 * gMul).toFixed(3)})`);
    rim.addColorStop(0.55, `rgba(245, 158, 11, ${Math.min(0.18, 0.08 * gMul).toFixed(3)})`);
    rim.addColorStop(1, `rgba(120, 53, 15, ${Math.min(0.24, 0.13 * gMul).toFixed(3)})`);
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, width, height);
  } else if (mood === 'dramatic_night') {
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.44,
      Math.min(width, height) * 0.28,
      width * 0.5,
      height * 0.44,
      Math.max(width, height) * 0.78,
    );
    vig.addColorStop(0, 'rgba(30, 58, 138, 0.03)');
    vig.addColorStop(0.68, `rgba(15, 23, 42, ${Math.min(0.28, 0.16 * gMul).toFixed(3)})`);
    vig.addColorStop(1, `rgba(2, 6, 23, ${Math.min(0.40, 0.30 * gMul).toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  } else if (mood === 'neon') {
    const split = ctx.createLinearGradient(0, height * 0.2, width, height * 0.8);
    split.addColorStop(0, `rgba(34, 211, 238, ${Math.min(0.32, 0.20 * gMul).toFixed(3)})`);
    split.addColorStop(0.5, 'rgba(15, 23, 42, 0.03)');
    split.addColorStop(1, `rgba(232, 121, 249, ${Math.min(0.32, 0.20 * gMul).toFixed(3)})`);
    ctx.fillStyle = split;
    ctx.fillRect(0, 0, width, height);
  } else if (mood === 'divine_glow') {
    const pulse = 0.92 + Math.sin(globalSec * 1.4) * 0.08;
    const topGlow = ctx.createRadialGradient(
      width * 0.5,
      height * 0.14,
      12,
      width * 0.5,
      height * 0.26,
      Math.max(width, height) * 0.58 * pulse,
    );
    topGlow.addColorStop(0, `rgba(254, 240, 138, ${Math.min(0.34, 0.24 * gMul).toFixed(3)})`);
    topGlow.addColorStop(0.55, `rgba(251, 191, 36, ${Math.min(0.18, 0.08 * gMul).toFixed(3)})`);
    topGlow.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = topGlow;
    ctx.fillRect(0, 0, width, height);
  } else if (mood === 'daylight') {
    const air = ctx.createLinearGradient(0, 0, width * 0.7, height * 0.8);
    air.addColorStop(0, `rgba(255, 251, 235, ${Math.min(0.24, 0.15 * gMul).toFixed(3)})`);
    air.addColorStop(1, `rgba(224, 242, 254, ${Math.min(0.12, 0.05 * gMul).toFixed(3)})`);
    ctx.fillStyle = air;
    ctx.fillRect(0, 0, width, height);
  } else if (mood === 'dramatic_rim') {
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.43,
      Math.min(width, height) * 0.26,
      width * 0.5,
      height * 0.43,
      Math.max(width, height) * 0.78,
    );
    vig.addColorStop(0, 'rgba(253, 186, 116, 0.04)');
    vig.addColorStop(0.66, `rgba(15, 23, 42, ${Math.min(0.24, 0.14 * gMul).toFixed(3)})`);
    vig.addColorStop(1, `rgba(2, 6, 23, ${Math.min(0.36, 0.26 * gMul).toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}

/**
 * Renders pure closed-form, deterministic 60 FPS ambient storytelling particles/lines
 * strictly behind foreground UI/cards/captions.
 */
export function drawDeterministicAmbientEffect(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  effect: BlueprintAmbientEffect | undefined;
  globalSec: number;
  accent: string;
  metallic: string;
  topHeaderClearY?: number;
  glowIntensity?: number;
  maxGlowAlpha?: number;
}): void {
  const {
    ctx,
    width,
    height,
    effect,
    globalSec,
    accent,
    metallic,
    topHeaderClearY = 0,
    glowIntensity = 1.0,
    maxGlowAlpha,
  } = params;
  if (!effect || effect === 'none') return;
  const sparkGlowMul = clamp(Number.isFinite(glowIntensity) ? glowIntensity : 1.0, 0.25, 1.45);
  const sparkAlphaCap =
    typeof maxGlowAlpha === 'number' && Number.isFinite(maxGlowAlpha)
      ? clamp(maxGlowAlpha, 0.08, 1)
      : 1;

  const scaleUnit = Math.max(0.85, Math.min(2.0, Math.min(width, height) / 720));
  const safeTopY = Math.max(0, Math.min(height * 0.28, topHeaderClearY));
  const captionBandTopY = height * 0.74;
  const headerAlphaAtten = (py: number): number => {
    let att = 1;
    if (safeTopY > 8 && py < safeTopY + 12) {
      att =
        py <= safeTopY * 0.72
          ? 0.14
          : 0.14 + 0.86 * clamp((py - safeTopY * 0.72) / Math.max(12, safeTopY * 0.28 + 12), 0, 1);
    }
    if (py > captionBandTopY) {
      const capT = clamp((py - captionBandTopY) / Math.max(24, height * 0.14), 0, 1);
      att *= 1 - capT * 0.82;
    }
    return att;
  };

  ctx.save();

  if (effect === 'sun_dust') {
    const count = 28;
    const minY = Math.max(height * 0.09, safeTopY + 6);
    const spanY = Math.max(height * 0.45, height * 0.78 - minY);
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < count; i++) {
      const h1 = detHash(i * 3.1 + 1);
      const h2 = detHash(i * 5.7 + 2);
      const h3 = detHash(i * 9.3 + 3);
      const x = ((h1 * width + Math.sin(globalSec * (0.35 + h3 * 0.3) + i * 1.4) * width * 0.05) + width) % width;
      const y = minY + (((h2 * spanY - globalSec * (10 + h3 * 14)) % spanY + spanY) % spanY);
      const r = (2.1 + h3 * 3.4) * scaleUnit;
      const alpha =
        Math.min(
          sparkAlphaCap,
          (0.34 + (0.5 + 0.5 * Math.sin(globalSec * 2.1 + i * 2.3)) * 0.42) * sparkGlowMul,
        ) * headerAlphaAtten(y);
      // Soft luminous outer halo + crisp bright core
      ctx.fillStyle = i % 3 === 0 ? `rgba(255, 251, 235, ${(alpha * 0.35).toFixed(2)})` : `rgba(253, 224, 71, ${(alpha * 0.32).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, r * 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = i % 3 === 0 ? `rgba(255, 251, 235, ${Math.min(1, alpha).toFixed(2)})` : `rgba(253, 224, 71, ${Math.min(1, alpha * 0.92).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (effect === 'rain') {
    const count = 34;
    const slantX = -Math.min(12, width * 0.014);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.32)';
    ctx.lineWidth = Math.max(1.1, Math.min(width, height) * 0.002);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const h1 = detHash(i * 4.3 + 7);
      const h2 = detHash(i * 7.1 + 11);
      const h3 = detHash(i * 11.9 + 13);
      const dropLen = (12 + h3 * 14) * scaleUnit;
      const prog = (h2 + globalSec * (0.78 + h3 * 0.34)) % 1;
      const y = prog * (height * 0.80);
      const x = ((h1 * width + prog * slantX * 6) % width + width) % width;
      ctx.moveTo(x, y);
      ctx.lineTo(x + slantX * (dropLen / 24), y + dropLen);
    }
    ctx.stroke();

    // Subtle ground splash ripples near y = 0.73h
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.24)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const h1 = detHash(i * 13.7 + 19);
      const phase = (globalSec * 1.6 + h1 * 4) % 1;
      const rx = width * (0.1 + h1 * 0.8);
      const ry = height * (0.725 + detHash(i * 2.9) * 0.04);
      ctx.globalAlpha = (1 - phase) * 0.38;
      ctx.beginPath();
      ctx.ellipse(rx, ry, 4 + phase * 14, 1.5 + phase * 4.2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (effect === 'snow') {
    const count = 30;
    for (let i = 0; i < count; i++) {
      const h1 = detHash(i * 2.7 + 5);
      const h2 = detHash(i * 6.3 + 9);
      const h3 = detHash(i * 8.9 + 17);
      const prog = (h2 + globalSec * (0.12 + h3 * 0.11)) % 1;
      const y = prog * height * 0.82;
      const sway = Math.sin(globalSec * (1.2 + h3) + i * 2.1) * width * 0.032;
      const x = ((h1 * width + sway) % width + width) % width;
      const r = (2.2 + h3 * 3.6) * scaleUnit;
      const a = (0.44 + h3 * 0.44) * headerAlphaAtten(y);
      ctx.fillStyle = `rgba(248, 250, 252, ${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (effect === 'sparks') {
    const count = 28;
    const minY = Math.max(height * 0.10, safeTopY + 8);
    ctx.globalCompositeOperation =
      sparkGlowMul <= 0.9 || sparkAlphaCap < 0.85 ? 'screen' : 'lighter';
    for (let i = 0; i < count; i++) {
      const h1 = detHash(i * 3.9 + 21);
      const h2 = detHash(i * 5.3 + 23);
      const h3 = detHash(i * 10.1 + 29);
      const prog = (h2 + globalSec * (0.28 + h3 * 0.25)) % 1;
      const y = height * 0.80 - prog * Math.max(height * 0.45, height * 0.80 - minY);
      const curl = Math.sin(globalSec * (2.6 + h3 * 1.5) + i * 1.9) * width * 0.038;
      const x = ((h1 * width + curl) % width + width) % width;
      const alpha = Math.min(
        sparkAlphaCap,
        Math.sin(prog * Math.PI) * 0.88 * sparkGlowMul * headerAlphaAtten(y),
      );
      const r = (2.4 + (1 - prog) * 3.4) * scaleUnit;
      ctx.fillStyle = i % 2 === 0 ? accent : metallic;
      ctx.globalAlpha = Math.min(sparkAlphaCap, alpha * 0.34);
      ctx.beginPath();
      ctx.arc(x, y, r * 2.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = Math.min(sparkAlphaCap, alpha);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFBEB';
      ctx.globalAlpha = Math.min(sparkAlphaCap * 0.9, alpha * 0.82);
      ctx.beginPath();
      ctx.arc(x, y, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (effect === 'petals') {
    const count = 24;
    const petalColors = ['#FB7185', '#FBBF24', '#F97316', '#FDA4AF'];
    const minY = Math.max(height * 0.08, safeTopY + 4);
    for (let i = 0; i < count; i++) {
      const h1 = detHash(i * 4.7 + 31);
      const h2 = detHash(i * 8.1 + 37);
      const h3 = detHash(i * 12.3 + 41);
      const prog = (h2 + globalSec * (0.13 + h3 * 0.1)) % 1;
      const y = minY + prog * Math.max(height * 0.45, height * 0.82 - minY);
      const sway = Math.sin(globalSec * (1.5 + h3 * 0.8) + i * 2.4) * width * 0.048;
      const x = ((h1 * width + sway + globalSec * 12) % width + width) % width;
      const rot = globalSec * (1.2 + h3 * 1.4) + i;
      const rx = (5.0 + h3 * 3.8) * scaleUnit;
      const ry = rx * 0.54;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = petalColors[i % petalColors.length];
      ctx.globalAlpha = 0.76 * Math.sin(clamp(prog * 1.1, 0.05, 0.95) * Math.PI) * headerAlphaAtten(y);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (effect === 'speed_lines') {
    // Crisp radial anime action speed lines confined strictly to the outer perimeter (zero stray lines across characters/mid-frame)
    const count = 24;
    const cx = width * 0.5;
    const cy = height * 0.48;
    const outerRx = width * 0.62;
    const outerRy = height * 0.62;
    const innerRx = width * 0.43;
    const innerRy = height * 0.41;
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.sin(globalSec * 9 + i) * 0.01;
      const pulseFrac = ((globalSec * 3.0 + detHash(i * 6.7)) % 1) * 0.09;
      const innerMul = 1 + detHash(i * 3.3) * 0.08 + pulseFrac;
      const x0 = cx + Math.cos(angle) * innerRx * innerMul;
      const y0 = cy + Math.sin(angle) * innerRy * innerMul;
      const x1 = cx + Math.cos(angle) * outerRx;
      const y1 = cy + Math.sin(angle) * outerRy;
      const grad = ctx.createLinearGradient(x0, y0, x1, y1);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.24)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0.34)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = i % 3 === 0 ? 2.1 : 1.2;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  } else if (effect === 'flower_shower') {
    // Lush devotional/celebratory shower of 5-petal marigold, rose & lotus blossoms + fluttering petals
    const blossomPalette = ['#FB7185', '#F97316', '#FBBF24', '#F43F5E', '#EC4899'];
    const blossomCount = 16;
    const minFlowerY = Math.max(height * 0.06, safeTopY + 2);
    for (let i = 0; i < blossomCount; i++) {
      const h1 = detHash(i * 5.3 + 47);
      const h2 = detHash(i * 7.9 + 53);
      const h3 = detHash(i * 11.7 + 59);
      const prog = (h2 + globalSec * (0.12 + h3 * 0.09)) % 1;
      const y = minFlowerY + prog * Math.max(height * 0.42, height * 0.80 - minFlowerY);
      const sway = Math.sin(globalSec * (1.3 + h3 * 0.9) + i * 2.1) * width * 0.045;
      const x = ((h1 * width + sway + globalSec * (6 + h3 * 8)) % width + width) % width;
      const rot = globalSec * (0.9 + h3 * 1.1) + i * 1.3;
      const petalR = (4.2 + h3 * 3.6) * Math.max(0.75, Math.min(1.25, Math.min(width, height) / 720));
      const alpha = 0.72 * Math.sin(clamp(prog, 0.03, 0.97) * Math.PI) * headerAlphaAtten(y);
      const col = blossomPalette[i % blossomPalette.length];

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = col;
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(
          Math.cos(a) * petalR * 0.68,
          Math.sin(a) * petalR * 0.68,
          petalR * 0.62,
          petalR * 0.38,
          a,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(0, 0, petalR * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Secondary loose micro-petals for depth
    for (let i = 0; i < 14; i++) {
      const h1 = detHash(i * 3.7 + 101);
      const h2 = detHash(i * 6.9 + 103);
      const h3 = detHash(i * 9.1 + 107);
      const prog = (h2 + globalSec * (0.16 + h3 * 0.11)) % 1;
      const y = minFlowerY + prog * Math.max(height * 0.42, height * 0.79 - minFlowerY);
      const x = ((h1 * width + Math.sin(globalSec * 2 + i) * width * 0.04) % width + width) % width;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(globalSec * 1.9 + i);
      ctx.globalAlpha = 0.46 * Math.sin(clamp(prog, 0.05, 0.95) * Math.PI) * headerAlphaAtten(y);
      ctx.fillStyle = blossomPalette[(i + 2) % blossomPalette.length];
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.8 + h3 * 2.2, 1.9 + h3 * 1.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (effect === 'lightning') {
    // Cinematic double-flicker forked lightning bolts with additive bloom halos
    const strike = computeLightningStrikeState(globalSec);
    const { cycleIdx, flashEnv } = strike;
    const glowMul = clamp(Number.isFinite(glowIntensity) ? glowIntensity : 1.0, 0.4, 1.8);
    if (flashEnv > 0.08) {
      const startX = width * (0.14 + detHash(cycleIdx * 17.3 + 5) * 0.72);
      const boltH = height * (0.36 + detHash(cycleIdx * 9.1 + 2) * 0.16);

      // Additive upper sky bloom anchoring the storm discharge
      ctx.globalCompositeOperation = 'screen';
      const skyFlash = ctx.createRadialGradient(
        startX,
        0,
        Math.min(width, height) * 0.02,
        startX,
        boltH * 0.35,
        Math.max(width, height) * 0.65,
      );
      skyFlash.addColorStop(0, `rgba(224, 242, 254, ${Math.min(0.28, flashEnv * 0.22 * glowMul).toFixed(3)})`);
      skyFlash.addColorStop(0.5, `rgba(56, 189, 248, ${Math.min(0.16, flashEnv * 0.12 * glowMul).toFixed(3)})`);
      skyFlash.addColorStop(1, 'rgba(14, 165, 233, 0)');
      ctx.fillStyle = skyFlash;
      ctx.fillRect(0, 0, width, height * 0.72);

      // Jagged main bolt with organic multi-segment midpoint deviation
      const segs = 9;
      const pts: Array<[number, number]> = [[startX, 0]];
      let curX = startX;
      let curY = 0;
      for (let s = 1; s <= segs; s++) {
        const jitter = (detHash(cycleIdx * 41 + s * 7.7) - 0.5) * width * 0.085;
        curX = clamp(curX + jitter, width * 0.07, width * 0.93);
        curY = (s / segs) * boltH;
        pts.push([curX, curY]);
      }

      const bloomGrad = ctx.createLinearGradient(0, 0, 0, boltH * 1.12);
      bloomGrad.addColorStop(0, `rgba(56, 189, 248, ${Math.min(0.45, flashEnv * 0.34 * glowMul).toFixed(3)})`);
      bloomGrad.addColorStop(0.68, `rgba(125, 211, 252, ${Math.min(0.30, flashEnv * 0.22 * glowMul).toFixed(3)})`);
      bloomGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');

      const outerGrad = ctx.createLinearGradient(0, 0, 0, boltH * 1.08);
      outerGrad.addColorStop(0, `rgba(125, 211, 252, ${Math.min(0.85, flashEnv * 0.68 * glowMul).toFixed(3)})`);
      outerGrad.addColorStop(0.75, `rgba(186, 230, 253, ${Math.min(0.62, flashEnv * 0.44 * glowMul).toFixed(3)})`);
      outerGrad.addColorStop(1, 'rgba(125, 211, 252, 0)');

      const coreGrad = ctx.createLinearGradient(0, 0, 0, boltH * 1.05);
      coreGrad.addColorStop(0, `rgba(255, 255, 255, ${Math.min(1, flashEnv * 0.98).toFixed(3)})`);
      coreGrad.addColorStop(0.78, `rgba(240, 249, 255, ${Math.min(0.85, flashEnv * 0.72).toFixed(3)})`);
      coreGrad.addColorStop(1, 'rgba(240, 249, 255, 0)');

      const strokeBolt = (
        pathPts: Array<[number, number]>,
        bloomW: number,
        outerW: number,
        coreW: number,
      ) => {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        pathPts.forEach(([px, py], idx) => {
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = bloomGrad;
        ctx.lineWidth = bloomW;
        ctx.stroke();
        ctx.strokeStyle = outerGrad;
        ctx.lineWidth = outerW;
        ctx.stroke();
        ctx.strokeStyle = coreGrad;
        ctx.lineWidth = coreW;
        ctx.stroke();
      };

      const boltScaleUnit = Math.max(1, Math.min(width, height) / 720);
      strokeBolt(pts, 18 * boltScaleUnit, 7.2 * boltScaleUnit, 2.4 * boltScaleUnit);

      // Upper dramatic fork branch
      const branchRoot = pts[2];
      if (branchRoot) {
        const dir = detHash(cycleIdx * 23.1) > 0.5 ? 1 : -1;
        const branchPts: Array<[number, number]> = [
          branchRoot,
          [branchRoot[0] + dir * width * 0.045, Math.min(boltH * 0.9, branchRoot[1] + boltH * 0.14)],
          [branchRoot[0] + dir * width * 0.082, Math.min(boltH * 0.98, branchRoot[1] + boltH * 0.28)],
          [branchRoot[0] + dir * width * 0.11, Math.min(boltH * 1.04, branchRoot[1] + boltH * 0.39)],
        ];
        strokeBolt(branchPts, 10 * boltScaleUnit, 4.1 * boltScaleUnit, 1.3 * boltScaleUnit);
      }

      // Secondary opposite lower fork for cinematic realism
      const lowerRoot = pts[5];
      if (lowerRoot) {
        const dir2 = detHash(cycleIdx * 23.1) > 0.5 ? -1 : 1;
        const branchPts2: Array<[number, number]> = [
          lowerRoot,
          [lowerRoot[0] + dir2 * width * 0.036, Math.min(boltH * 1.02, lowerRoot[1] + boltH * 0.12)],
          [lowerRoot[0] + dir2 * width * 0.068, Math.min(boltH * 1.08, lowerRoot[1] + boltH * 0.22)],
        ];
        strokeBolt(branchPts2, 7.5 * boltScaleUnit, 3.0 * boltScaleUnit, 1.0 * boltScaleUnit);
      }
    }
  } else if (effect === 'fireflies') {
    // Warm drifting bioluminescent orbs with crisp additive glow halos
    const count = 26;
    const minY = Math.max(height * 0.18, safeTopY + 12);
    const spanY = Math.max(height * 0.35, height * 0.80 - minY);
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < count; i++) {
      const h1 = detHash(i * 4.1 + 61);
      const h2 = detHash(i * 6.7 + 67);
      const h3 = detHash(i * 10.9 + 71);
      const x =
        ((h1 * width + Math.sin(globalSec * (0.45 + h3 * 0.4) + i * 1.9) * width * 0.08) % width +
          width) %
        width;
      const y =
        minY + h2 * spanY +
        Math.cos(globalSec * (0.65 + h3 * 0.45) + i * 2.3) * height * 0.04;
      const blink = Math.pow(0.5 + 0.5 * Math.sin(globalSec * (1.8 + h3 * 1.6) + i * 3.1), 1.4);
      if (blink < 0.08) continue;
      const coreR = (2.4 + h3 * 2.4) * scaleUnit;
      const haloR = coreR * 5.2;
      const glow = ctx.createRadialGradient(x, y, 0.5, x, y, haloR);
      glow.addColorStop(0, `rgba(254, 249, 195, ${Math.min(1, blink * 0.98 * headerAlphaAtten(y)).toFixed(2)})`);
      glow.addColorStop(0.35, `rgba(217, 249, 157, ${(blink * 0.56 * headerAlphaAtten(y)).toFixed(2)})`);
      glow.addColorStop(1, 'rgba(163, 230, 53, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, haloR, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (effect === 'divine_aura') {
    // Soft rotating sacred golden rays from upper-center + rising luminous motes
    const cx = width * 0.5;
    const cy = height * 0.28;
    const rayCount = 12;
    const maxR = Math.hypot(width, height) * 0.72;
    const baseSpin = globalSec * 0.08;
    for (let i = 0; i < rayCount; i++) {
      const a0 = baseSpin + (i / rayCount) * Math.PI * 2;
      const halfSpan = (Math.PI / rayCount) * (0.36 + 0.14 * Math.sin(globalSec * 0.9 + i));
      const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, maxR);
      grad.addColorStop(0, 'rgba(254, 243, 199, 0.20)');
      grad.addColorStop(0.45, 'rgba(251, 191, 36, 0.09)');
      grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, maxR, a0 - halfSpan, a0 + halfSpan);
      ctx.closePath();
      ctx.fill();
    }
    // Gentle rising sacred gold motes
    for (let i = 0; i < 18; i++) {
      const h1 = detHash(i * 5.9 + 73);
      const h2 = detHash(i * 8.3 + 79);
      const h3 = detHash(i * 12.1 + 83);
      const prog = (h2 + globalSec * (0.14 + h3 * 0.1)) % 1;
      const y = height * 0.84 - prog * height * 0.74;
      const x = ((h1 * width + Math.sin(globalSec * 1.1 + i * 2) * width * 0.03) % width + width) % width;
      const alpha = Math.sin(prog * Math.PI) * 0.65;
      const r = 1.6 + h3 * 2.4;
      ctx.fillStyle = i % 2 === 0 ? `rgba(254, 240, 138, ${alpha.toFixed(2)})` : `rgba(255, 255, 255, ${(alpha * 0.85).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (effect === 'confetti') {
    // Celebratory tumbling multi-color confetti strips with 3D flip foreshortening
    const colors = ['#F43F5E', '#F59E0B', '#10B981', '#38BDF8', '#A855F7', '#FACC15'];
    const confettiScale = Math.max(1, Math.min(width, height) / 720);
    const count = 32;
    for (let i = 0; i < count; i++) {
      const h1 = detHash(i * 3.7 + 89);
      const h2 = detHash(i * 6.1 + 97);
      const h3 = detHash(i * 11.3 + 109);
      const prog = (h2 + globalSec * (0.2 + h3 * 0.16)) % 1;
      const y = -16 * confettiScale + prog * (height * 0.9);
      const sway = Math.sin(globalSec * (2.2 + h3 * 1.4) + i * 2.7) * width * 0.04;
      const x = ((h1 * width + sway) % width + width) % width;
      const rot = globalSec * (2.6 + h3 * 2.4) + i;
      const flip = Math.cos(globalSec * (4.2 + h3 * 3.1) + i * 1.7);
      const cw = (6 + h3 * 4.5) * confettiScale;
      const ch = Math.max(1.4 * confettiScale, (3 + h3 * 2.2) * confettiScale * Math.abs(flip));
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.globalAlpha = 0.82 * Math.sin(clamp(prog, 0.03, 0.97) * Math.PI);
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(-cw * 0.5, -ch * 0.5, cw, ch);
      ctx.restore();
    }
  } else if (effect === 'mist') {
    // Layered drifting translucent ground mist/fog bands near lower horizon
    const bandCount = 7;
    for (let i = 0; i < bandCount; i++) {
      const h1 = detHash(i * 7.3 + 113);
      const h2 = detHash(i * 11.1 + 127);
      const speed = (i % 2 === 0 ? 1 : -1) * (10 + h2 * 14);
      const span = width * 1.35;
      const cx = (((h1 * span + globalSec * speed) % span) + span) % span - width * 0.18;
      const cy = height * (0.64 + (i / bandCount) * 0.22);
      const rx = width * (0.26 + h2 * 0.2);
      const ry = height * (0.045 + h1 * 0.035);
      const fogGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
      fogGrad.addColorStop(0, 'rgba(226, 232, 240, 0.22)');
      fogGrad.addColorStop(0.55, 'rgba(226, 232, 240, 0.09)');
      fogGrad.addColorStop(1, 'rgba(226, 232, 240, 0)');
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / Math.max(1, rx));
      ctx.fillStyle = fogGrad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
}

const MAX_LAYER_PATH2D_LRU = 2048;
const layerPath2DCache = new Map<string, Path2D | null>();

function getCachedLayerPath2D(d: string): Path2D | null {
  if (!d || typeof Path2D === 'undefined') return null;
  if (layerPath2DCache.has(d)) {
    const hit = layerPath2DCache.get(d) ?? null;
    layerPath2DCache.delete(d);
    layerPath2DCache.set(d, hit);
    return hit;
  }
  while (layerPath2DCache.size >= MAX_LAYER_PATH2D_LRU) {
    const oldestKey = layerPath2DCache.keys().next().value;
    if (oldestKey !== undefined) layerPath2DCache.delete(oldestKey);
    else break;
  }
  let created: Path2D | null = null;
  try {
    created = new Path2D(d);
  } catch {
    created = null;
  }
  layerPath2DCache.set(d, created);
  return created;
}

export function subscribeBlueprintLayerImageLoads(listener: () => void): () => void {
  return subscribeBlueprintImageLoads(listener);
}

/**
 * Safely decodes percent-encoded UTF-8 sequences inside inline SVG data URIs without throwing
 * when raw `%` characters appear in SVG attributes (such as `offset="50%"` or `width="100%"`).
 */
function safeDecodeInlineSvgPercentPayload(payload: string): string {
  if (!/%[0-9a-f]{2}/i.test(payload)) return payload;
  try {
    return decodeURIComponent(payload);
  } catch {
    // Decode only valid contiguous percent-encoded runs so literal `%` signs (e.g. `50%`) never abort decoding!
    return payload.replace(/(?:%[0-9a-f]{2})+/gi, (seq) => {
      try {
        return decodeURIComponent(seq);
      } catch {
        return seq;
      }
    });
  }
}

/**
 * Sanitizes and prepares inline SVG markup (`<svg ...>`) so unencoded `#` hex colors, quotes,
 * newlines, or missing/percentage `width`/`height` attributes NEVER break `HTMLImageElement` loading
 * or cause Canvas2D `ctx.drawImage` to draw an invisible 0x0 image.
 */
function sanitizeAndPrepareInlineSvgMarkup(rawSvg: string): string {
  let clean = rawSvg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .trim();
  if (!/^<svg[\s>]/i.test(clean)) {
    const svgIdx = clean.search(/<svg[\s>]/i);
    if (svgIdx >= 0) clean = clean.slice(svgIdx);
  }
  const openTagMatch = clean.match(/^<svg([^>]*)>/i);
  if (openTagMatch) {
    let attrs = openTagMatch[1];
    if (!/\bxmlns\s*=/i.test(attrs)) {
      attrs += ' xmlns="http://www.w3.org/2000/svg"';
    }
    const vbMatch = attrs.match(
      /\bviewBox\s*=\s*["']\s*[-+]?(?:\d*\.\d+|\d+)[\s,]+[-+]?(?:\d*\.\d+|\d+)[\s,]+(\d*\.\d+|\d+)[\s,]+(\d*\.\d+|\d+)\s*["']/i,
    );
    const vbW = vbMatch ? Math.max(16, Math.round(Number(vbMatch[1]) || 256)) : 256;
    const vbH = vbMatch ? Math.max(16, Math.round(Number(vbMatch[2]) || 256)) : 256;

    const widthAttrMatch = attrs.match(/\bwidth\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const heightAttrMatch = attrs.match(/\bheight\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const rawWidthVal = (widthAttrMatch?.[1] ?? widthAttrMatch?.[2] ?? widthAttrMatch?.[3] ?? '').trim();
    const rawHeightVal = (heightAttrMatch?.[1] ?? heightAttrMatch?.[2] ?? heightAttrMatch?.[3] ?? '').trim();
    const hasNumericWidth = /^\d+(?:\.\d+)?(?:px)?$/i.test(rawWidthVal) && Number.parseFloat(rawWidthVal) > 0;
    const hasNumericHeight = /^\d+(?:\.\d+)?(?:px)?$/i.test(rawHeightVal) && Number.parseFloat(rawHeightVal) > 0;

    if (!hasNumericWidth) {
      if (widthAttrMatch) {
        attrs = attrs.replace(/\bwidth\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, `width="${vbW}"`);
      } else {
        attrs += ` width="${vbW}"`;
      }
    }
    if (!hasNumericHeight) {
      if (heightAttrMatch) {
        attrs = attrs.replace(/\bheight\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, `height="${vbH}"`);
      } else {
        attrs += ` height="${vbH}"`;
      }
    }
    clean = `<svg${attrs}>${clean.slice(openTagMatch[0].length)}`;
  }
  return clean;
}

export function normalizeBlueprintImageSrc(rawSrc?: string | null): string | null {
  if (!rawSrc || typeof rawSrc !== 'string') return null;
  const trimmed = rawSrc.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('<svg') || /^<\?xml[\s\S]*?<svg/i.test(trimmed)) {
    const prepared = sanitizeAndPrepareInlineSvgMarkup(trimmed);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(prepared)}`;
  }

  if (/^data:image\/svg\+xml/i.test(trimmed)) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx < 0) return null;
    const header = trimmed.slice(0, commaIdx);
    const payload = trimmed.slice(commaIdx + 1);
    if (/;base64/i.test(header)) {
      // Decode base64 SVG so missing/percentage width & height are injected from viewBox too!
      if (typeof atob === 'function') {
        try {
          const bin = atob(payload.replace(/\s+/g, ''));
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const decodedSvg =
            typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8').decode(bytes) : bin;
          if (/<svg[\s>]/i.test(decodedSvg)) {
            const prepared = sanitizeAndPrepareInlineSvgMarkup(decodedSvg);
            return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(prepared)}`;
          }
        } catch {
          return trimmed;
        }
      }
      return trimmed;
    }
    const decoded = safeDecodeInlineSvgPercentPayload(payload);
    const prepared = sanitizeAndPrepareInlineSvgMarkup(decoded);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(prepared)}`;
  }

  if (/^(data:image\/|https?:\/\/|blob:|idb:\/\/|\/)/i.test(trimmed)) {
    if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(trimmed)) {
      const commaIdx = trimmed.indexOf(',');
      if (commaIdx > 0) {
        return `${trimmed.slice(0, commaIdx + 1)}${trimmed.slice(commaIdx + 1).replace(/\s+/g, '')}`;
      }
    }
    return trimmed;
  }
  return null;
}

export async function preloadBlueprintLayerImages(urls: string[]): Promise<void> {
  const unique = Array.from(
    new Set(
      urls
        .map((u) => normalizeBlueprintImageSrc(u) || resolveBlueprintMediaRefAlias(u))
        .filter((u): u is string => Boolean(u)),
    ),
  );
  if (unique.length === 0 || (typeof Image === 'undefined' && typeof createImageBitmap === 'undefined')) return;
  await Promise.all(unique.map((url) => preloadBlueprintImageUrl(url, 4000)));
}

export function getCachedBlueprintLayerImage(rawUrl?: string | null): BlueprintDecodedImage | null {
  const url = normalizeBlueprintImageSrc(rawUrl) || resolveBlueprintMediaRefAlias(rawUrl);
  if (!url) return null;
  return getCachedBlueprintImage(url);
}

function getOrLoadLayerImage(rawUrl: string): BlueprintDecodedImage | null {
  const url = normalizeBlueprintImageSrc(rawUrl) || resolveBlueprintMediaRefAlias(rawUrl);
  if (!url) return null;
  return getOrRequestBlueprintImage(url);
}

function parseLayerGradientUnit(v: unknown, def: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) {
    return Math.abs(v) > 1.5 ? v / 100 : v;
  }
  if (typeof v === 'string') {
    const t = v.trim();
    const isPct = t.endsWith('%');
    const n = Number.parseFloat(t.replace('%', ''));
    if (Number.isFinite(n)) return isPct || Math.abs(n) > 1.5 ? n / 100 : n;
  }
  return def;
}

function parseLayerStopOffset(v: unknown, idx: number, total: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) {
    return clamp(v > 1.001 ? v / 100 : v, 0, 1);
  }
  if (typeof v === 'string') {
    const t = v.trim();
    const isPct = t.endsWith('%');
    const n = Number.parseFloat(t.replace('%', ''));
    if (Number.isFinite(n)) return clamp(isPct || n > 1.001 ? n / 100 : n, 0, 1);
  }
  return idx / Math.max(1, total - 1);
}

function isOpenVectorShape(sh: BlueprintCustomShape): boolean {
  const k = sh.kind || sh.type;
  if (k === 'path' && typeof sh.d === 'string') {
    return sh.closed !== true && !/[Zz]\b/.test(sh.d);
  }
  if (k === 'bezier') {
    if (typeof sh.d === 'string' && sh.d.trim()) {
      return sh.closed !== true && !/[Zz]\b/.test(sh.d);
    }
    return sh.closed !== true;
  }
  return false;
}

function buildLayerShapeFillStyle(
  ctx: CanvasRenderingContext2D,
  sh: BlueprintCustomShape,
  w: number,
  h: number,
  r: number,
  fallback?: string,
  centerOffsetX = 0,
  centerOffsetY = 0,
): string | CanvasGradient | undefined {
  const rawFill = sh.fill as unknown;
  const rawGrad =
    normalizeUniversalBlueprintGradient(sh.fillGradient) ??
    normalizeUniversalBlueprintGradient((sh as unknown as { gradient?: unknown }).gradient) ??
    normalizeUniversalBlueprintGradient(rawFill);

  const rawStringFill =
    typeof rawFill === 'string' && rawFill.trim() !== ''
      ? rawFill.trim()
      : undefined;
  const lowerFill = rawStringFill?.toLowerCase();
  const explicitTransparentFill = lowerFill === 'none' || lowerFill === 'transparent';
  const safeStringFill =
    rawStringFill && !explicitTransparentFill
      ? sanitizeUniversalBlueprintColor(rawStringFill, false)
      : undefined;
  const safeFallback = sanitizeUniversalBlueprintColor(fallback, false);

  if (rawGrad && Array.isArray(rawGrad.stops) && rawGrad.stops.length > 0) {
    const shapeKind = sh.kind || sh.type;
    const isRadialCircleKind =
      shapeKind === 'circle' ||
      shapeKind === 'ring' ||
      shapeKind === 'star' ||
      shapeKind === 'arc' ||
      shapeKind === 'wedge';
    const spanW = isRadialCircleKind ? Math.max(4, r * 2) : Math.max(4, Math.abs(w) || r * 2);
    const spanH = isRadialCircleKind ? Math.max(4, r * 2) : Math.max(4, Math.abs(h) || r * 2);
    const radialOuterR = isRadialCircleKind
      ? Math.max(2, r)
      : Math.max(spanW, spanH) * 0.55;
    let firstValidColor: string | undefined;
    try {
      const grad =
        rawGrad.type === 'radial'
          ? (() => {
              const cxNorm = parseLayerGradientUnit(rawGrad.cx, 0.5);
              const cyNorm = parseLayerGradientUnit(rawGrad.cy, 0.5);
              const gCx = centerOffsetX + (cxNorm - 0.5) * spanW;
              const gCy = centerOffsetY + (cyNorm - 0.5) * spanH;
              const hasR = rawGrad.r !== undefined && parseLayerGradientUnit(rawGrad.r, 0) > 0;
              const gOuterR = hasR
                ? Math.max(2, parseLayerGradientUnit(rawGrad.r, 0.5) * Math.max(spanW, spanH))
                : radialOuterR;
              return ctx.createRadialGradient(gCx, gCy, 0, gCx, gCy, gOuterR);
            })()
          : (() => {
              if (
                rawGrad.x1 !== undefined &&
                rawGrad.y1 !== undefined &&
                rawGrad.x2 !== undefined &&
                rawGrad.y2 !== undefined
              ) {
                const x1 = centerOffsetX + (parseLayerGradientUnit(rawGrad.x1, 0) - 0.5) * spanW;
                const y1 = centerOffsetY + (parseLayerGradientUnit(rawGrad.y1, 0) - 0.5) * spanH;
                const x2 = centerOffsetX + (parseLayerGradientUnit(rawGrad.x2, 1) - 0.5) * spanW;
                const y2 = centerOffsetY + (parseLayerGradientUnit(rawGrad.y2, 1) - 0.5) * spanH;
                if (Math.hypot(x2 - x1, y2 - y1) > 0.001) {
                  return ctx.createLinearGradient(x1, y1, x2, y2);
                }
              }
              const rad = (((rawGrad.angleDeg ?? 90) - 90) * Math.PI) / 180;
              const dx = Math.cos(rad) * spanW * 0.5;
              const dy = Math.sin(rad) * spanH * 0.5;
              return ctx.createLinearGradient(
                centerOffsetX - dx,
                centerOffsetY - dy,
                centerOffsetX + dx,
                centerOffsetY + dy,
              );
            })();
      let validStops = 0;
      for (let idx = 0; idx < rawGrad.stops.length; idx++) {
        const stop = rawGrad.stops[idx];
        const rawStopCol = sanitizeUniversalBlueprintColor(stop?.color, false);
        if (!rawStopCol) continue;
        let safeStopCol = rawStopCol;
        if (typeof stop?.opacity === 'number' && Number.isFinite(stop.opacity)) {
          const op = Math.max(0, Math.min(1, stop.opacity));
          const hex6 = /^#([0-9a-f]{6})$/i.exec(rawStopCol.trim());
          const hex3 = !hex6 ? /^#([0-9a-f]{3})$/i.exec(rawStopCol.trim()) : null;
          if (hex6) {
            const h = hex6[1];
            safeStopCol = `rgba(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}, ${Number(op.toFixed(3))})`;
          } else if (hex3) {
            const h = hex3[1];
            safeStopCol = `rgba(${parseInt(h[0] + h[0], 16)}, ${parseInt(h[1] + h[1], 16)}, ${parseInt(h[2] + h[2], 16)}, ${Number(op.toFixed(3))})`;
          } else {
            const rgb = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*\)$/i.exec(rawStopCol.trim());
            if (rgb) {
              const baseA = rgb[4] !== undefined ? Number(rgb[4]) : 1;
              const effA = Number.isFinite(baseA) ? Math.max(0, Math.min(1, baseA * op)) : op;
              safeStopCol = `rgba(${Math.round(Number(rgb[1]))}, ${Math.round(Number(rgb[2]))}, ${Math.round(Number(rgb[3]))}, ${Number(effA.toFixed(3))})`;
            }
          }
        }
        const off = parseLayerStopOffset(stop.offset, idx, rawGrad.stops.length);
        try {
          grad.addColorStop(off, safeStopCol);
          if (!firstValidColor) firstValidColor = safeStopCol;
          validStops++;
        } catch {
          // skip invalid color string
        }
      }
      if (validStops >= 2) return grad;
      if (firstValidColor) return firstValidColor;
    } catch {
      // fall through to safe solid fallback (never black!)
    }
    if (firstValidColor) return firstValidColor;
    if (safeStringFill) return safeStringFill;
    return isOpenVectorShape(sh) ? undefined : safeFallback;
  }

  if (explicitTransparentFill) return undefined;
  if (safeStringFill) return safeStringFill;
  // Open SVG paths / beziers without explicit fill MUST stay stroke-only (never auto-closed/filled!)
  if (isOpenVectorShape(sh)) return undefined;
  return !sh.stroke ? safeFallback : undefined;
}

function evaluateLayerShapeMotion(
  sh: BlueprintCustomShape,
  localSec: number,
  globalSec: number,
  dimScale: number,
): {
  dx: number;
  dy: number;
  scale: number;
  rotAddRad: number;
  alphaMul: number;
  strokeReveal: number;
} {
  const rawM = sh.motion;
  const m = typeof rawM === 'string' ? { type: rawM } : rawM;
  if (!m || !m.type || m.type === 'none') {
    return { dx: 0, dy: 0, scale: 1, rotAddRad: 0, alphaMul: 1, strokeReveal: 1 };
  }
  const delay = Math.max(0, m.delaySec ?? 0);
  const dur = Math.max(0.15, m.durationSec ?? 0.65);
  const elapsed = localSec - delay;
  const speed = m.speed ?? 2.2;
  const amp = m.amp ?? 1;

  if (m.type === 'fade_in') {
    if (elapsed <= 0) return { dx: 0, dy: 0, scale: 1, rotAddRad: 0, alphaMul: 0, strokeReveal: 1 };
    const p = evaluateBlueprintEasing(clamp(elapsed / dur, 0, 1), m.easing || 'ease_out_cubic');
    return { dx: 0, dy: 0, scale: 1, rotAddRad: 0, alphaMul: p, strokeReveal: 1 };
  }
  if (m.type === 'pop_in') {
    if (elapsed <= 0) return { dx: 0, dy: 0, scale: 0.01, rotAddRad: 0, alphaMul: 0, strokeReveal: 1 };
    const p = evaluateBlueprintEasing(clamp(elapsed / dur, 0, 1), m.easing || 'spring_soft');
    return { dx: 0, dy: 0, scale: Math.max(0.01, p), rotAddRad: 0, alphaMul: clamp(p * 1.4, 0, 1), strokeReveal: 1 };
  }
  if (m.type === 'slide_up') {
    if (elapsed <= 0) return { dx: 0, dy: 28 * dimScale, scale: 1, rotAddRad: 0, alphaMul: 0, strokeReveal: 1 };
    const p = evaluateBlueprintEasing(clamp(elapsed / dur, 0, 1), m.easing || 'ease_out_cubic');
    return { dx: 0, dy: (1 - p) * 28 * amp * dimScale, scale: 1, rotAddRad: 0, alphaMul: p, strokeReveal: 1 };
  }
  if (m.type === 'slide_left') {
    if (elapsed <= 0) return { dx: 36 * dimScale, dy: 0, scale: 1, rotAddRad: 0, alphaMul: 0, strokeReveal: 1 };
    const p = evaluateBlueprintEasing(clamp(elapsed / dur, 0, 1), m.easing || 'ease_out_cubic');
    return { dx: (1 - p) * 36 * amp * dimScale, dy: 0, scale: 1, rotAddRad: 0, alphaMul: p, strokeReveal: 1 };
  }
  if (m.type === 'draw_stroke') {
    if (elapsed <= 0) return { dx: 0, dy: 0, scale: 1, rotAddRad: 0, alphaMul: 0, strokeReveal: 0 };
    const p = evaluateBlueprintEasing(clamp(elapsed / dur, 0, 1), m.easing || 'ease_out_cubic');
    return { dx: 0, dy: 0, scale: 1, rotAddRad: 0, alphaMul: clamp(p * 1.3, 0, 1), strokeReveal: p };
  }
  if (m.type === 'breathe') {
    return { dx: 0, dy: 0, scale: 1 + Math.sin(globalSec * speed) * 0.045 * amp, rotAddRad: 0, alphaMul: 1, strokeReveal: 1 };
  }
  if (m.type === 'bob') {
    return { dx: 0, dy: Math.sin(globalSec * speed) * 5 * amp * dimScale, scale: 1, rotAddRad: 0, alphaMul: 1, strokeReveal: 1 };
  }
  if (m.type === 'sway' || m.type === 'wave') {
    return { dx: 0, dy: 0, scale: 1, rotAddRad: Math.sin(globalSec * speed) * 0.08 * amp, alphaMul: 1, strokeReveal: 1 };
  }
  if (m.type === 'rotate') {
    return { dx: 0, dy: 0, scale: 1, rotAddRad: globalSec * speed * 0.55 * amp, alphaMul: 1, strokeReveal: 1 };
  }
  if (m.type === 'pulse') {
    const s = 1 + Math.sin(globalSec * speed) * 0.08 * amp;
    const a = clamp(0.84 + Math.sin(globalSec * speed) * 0.16, 0.25, 1);
    return { dx: 0, dy: 0, scale: s, rotAddRad: 0, alphaMul: a, strokeReveal: 1 };
  }
  if (m.type === 'flicker') {
    const f = 0.78 + Math.sin(globalSec * (speed * 4.5)) * 0.14 + Math.cos(globalSec * (speed * 7.3)) * 0.08;
    return { dx: 0, dy: 0, scale: 0.96 + f * 0.08, rotAddRad: 0, alphaMul: clamp(f, 0.45, 1), strokeReveal: 1 };
  }
  return { dx: 0, dy: 0, scale: 1, rotAddRad: 0, alphaMul: 1, strokeReveal: 1 };
}

export const VALID_BLUEPRINT_BLEND_MODES = [
  'source-over',
  'screen',
  'multiply',
  'overlay',
  'lighter',
] as const;

export function normalizeBlueprintBlendMode(raw: unknown): BlueprintBlendMode | undefined {
  if (typeof raw !== 'string') return undefined;
  const slug = raw.trim().toLowerCase().replace(/[\s_]+/g, '-');
  if (!slug) return undefined;
  if (slug === 'add' || slug === 'plus-lighter') return 'lighter';
  if ((VALID_BLUEPRINT_BLEND_MODES as readonly string[]).includes(slug)) {
    return slug as BlueprintBlendMode;
  }
  return undefined;
}

export const CLIP_TO_PREVIOUS_SUPPORTED_KINDS = [
  'rect',
  'rounded_rect',
  'circle',
  'ellipse',
  'ring',
  'star',
  'polygon',
  'path',
  'wedge',
] as const;

const CLIP_TO_PREVIOUS_SUPPORTED_KIND_SET = new Set<string>(CLIP_TO_PREVIOUS_SUPPORTED_KINDS);

export function isClipToPreviousSupportedKind(kind: unknown): boolean {
  if (typeof kind !== 'string') return false;
  return CLIP_TO_PREVIOUS_SUPPORTED_KIND_SET.has(kind.trim().toLowerCase());
}

function traceLayerPolygonWithDeform(
  ctx: CanvasRenderingContext2D,
  sh: BlueprintCustomShape,
  opts: {
    boxW: number;
    boxH: number;
    scaleX: number;
    scaleY: number;
    isNormalized: boolean;
    globalSec: number;
  },
): void {
  const pts = sh.points;
  if (!Array.isArray(pts) || pts.length < 3) return;
  const { boxW, boxH, scaleX, scaleY, isNormalized, globalSec } = opts;
  const surfMode = sh.surfaceDeform;
  const dAmp = Math.max(0.1, Math.min(4, sh.deformAmp ?? 1));
  const dSpd = Math.max(0.2, Math.min(8, sh.deformSpeed ?? 2.6));
  const dimScale = isNormalized ? Math.min(boxW, boxH) * 0.01 : Math.min(Math.abs(scaleX), Math.abs(scaleY));

  let minPy = Infinity;
  let maxPy = -Infinity;
  if (surfMode) {
    for (let pi = 0; pi < pts.length; pi++) {
      const pt = pts[pi];
      const pty = Array.isArray(pt) ? pt[1] : pt.y;
      const py = isNormalized ? (clamp(pty, -1, 1) * boxH) / 2 : (pty - (sh.y ?? 0)) * scaleY;
      if (py < minPy) minPy = py;
      if (py > maxPy) maxPy = py;
    }
  }
  const spanPy = Math.max(4, maxPy - minPy);
  const deformUnit = surfMode
    ? surfMode === 'liquid'
      ? Math.max(1.2, Math.min(spanPy * 0.02 * dAmp, spanPy * 0.045, 14 * dAmp))
      : Math.min(spanPy * 0.24, Math.max(1.5, dimScale * 2.8) * dAmp)
    : 0;

  for (let idx = 0; idx < pts.length; idx++) {
    const pt = pts[idx];
    const ptx = Array.isArray(pt) ? pt[0] : pt.x;
    const pty = Array.isArray(pt) ? pt[1] : pt.y;
    let px = isNormalized ? (clamp(ptx, -1, 1) * boxW) / 2 : (ptx - (sh.x ?? 0)) * scaleX;
    let py = isNormalized ? (clamp(pty, -1, 1) * boxH) / 2 : (pty - (sh.y ?? 0)) * scaleY;
    if (surfMode && deformUnit > 0) {
      if (surfMode === 'cloth') {
        const pinWeight = Math.max(0, Math.min(1, (py - minPy) / spanPy));
        px += Math.sin(globalSec * dSpd * 1.7 + idx * 1.1 + py * 0.04) * deformUnit * pinWeight;
        py += Math.cos(globalSec * dSpd * 1.3 + idx * 0.9) * deformUnit * 0.35 * pinWeight;
      } else if (surfMode === 'flame') {
        const pinWeight = Math.max(0, Math.min(1, (maxPy - py) / spanPy));
        px +=
          (Math.sin(globalSec * dSpd * 3.2 + idx * 1.6) * 0.72 +
            Math.cos(globalSec * dSpd * 5.3 + idx * 2.3) * 0.38) *
          deformUnit *
          pinWeight;
        py -= Math.abs(Math.sin(globalSec * dSpd * 2.6 + idx * 1.2)) * deformUnit * 0.65 * pinWeight;
      } else if (surfMode === 'liquid') {
        const surfWeight = Math.max(0, Math.min(1, (maxPy - py) / spanPy));
        py += Math.sin(globalSec * dSpd * 1.45 + px * 0.018 + idx * 0.85) * deformUnit * surfWeight;
        px += Math.cos(globalSec * dSpd * 1.05 + idx * 0.7) * deformUnit * 0.22 * surfWeight;
      }
    }
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

interface LayerShapeClipSnapshot {
  sh: BlueprintCustomShape;
  shapeKind: string;
  shapeIdx: number;
  sx: number;
  sy: number;
  sw: number;
  shH: number;
  sr: number;
  totalRot: number;
  motScale: number;
  scaleX: number;
  scaleY: number;
  boxW: number;
  boxH: number;
  isNormalized: boolean;
}

function applyPreviousLayerShapeClipInContainerSpace(
  ctx: CanvasRenderingContext2D,
  prev: LayerShapeClipSnapshot,
  globalSec: number,
): void {
  const { sh, shapeKind, shapeIdx, sx, sy, sw, shH, sr, totalRot, motScale, scaleX, scaleY, boxW, boxH, isNormalized } =
    prev;
  if (!isClipToPreviousSupportedKind(shapeKind)) return;
  if (Math.abs(motScale) <= 1e-4) return;
  if (shapeKind === 'polygon' && (!Array.isArray(sh.points) || sh.points.length < 3)) return;
  if (shapeKind === 'path') {
    if (!sh.d || typeof Path2D === 'undefined') return;
    if (Math.abs(scaleX) <= 1e-4 || Math.abs(scaleY) <= 1e-4) return;
  }

  const p2d = shapeKind === 'path' && sh.d ? getCachedLayerPath2D(sh.d) : null;
  if (shapeKind === 'path' && !p2d) return;

  ctx.translate(sx, sy);
  if (Math.abs(totalRot) > 0.0001) {
    ctx.rotate(totalRot);
  }
  if (Math.abs(motScale - 1) > 0.001) {
    ctx.scale(motScale, motScale);
  }

  if (shapeKind === 'path' && p2d) {
    ctx.scale(scaleX, scaleY);
    ctx.clip(p2d);
    ctx.scale(1 / scaleX, 1 / scaleY);
  } else {
    ctx.beginPath();
    if (shapeKind === 'circle') {
      ctx.arc(0, 0, sr, 0, Math.PI * 2);
      ctx.clip();
    } else if (shapeKind === 'ring') {
      const innerR = Math.max(
        1,
        (sh.innerRadius ?? (sh.r ?? 10) * 0.62) *
          (isNormalized ? Math.min(boxW, boxH) : Math.min(Math.abs(scaleX), Math.abs(scaleY))),
      );
      const clampedInnerR = Math.min(sr - 1, innerR);
      ctx.arc(0, 0, sr, 0, Math.PI * 2);
      ctx.moveTo(clampedInnerR, 0);
      ctx.arc(0, 0, clampedInnerR, 0, Math.PI * 2, true);
      ctx.clip('evenodd');
    } else if (shapeKind === 'ellipse') {
      ctx.ellipse(0, 0, sw * 0.5, shH * 0.5, 0, 0, Math.PI * 2);
      ctx.clip();
    } else if (shapeKind === 'rect' || shapeKind === 'rounded_rect') {
      const rx = -sw * 0.5;
      const ry = -shH * 0.5;
      if (shapeKind === 'rect' && sh.surfaceDeform === 'liquid' && sw >= 12 && shH >= 6) {
        const dAmp = Math.max(0.1, Math.min(4, sh.deformAmp ?? 1));
        const dSpd = Math.max(0.2, Math.min(8, sh.deformSpeed ?? 2.4));
        const waveAmp = Math.max(1.2, Math.min(shH * 0.018 * dAmp, shH * 0.045, 14 * dAmp));
        const segs = Math.max(14, Math.min(48, Math.round(sw / 28)));
        const rightX = sw * 0.5;
        const botY = shH * 0.5;
        for (let k = 0; k <= segs; k++) {
          const u = k / segs;
          const x = rx + u * sw;
          const wy =
            ry +
            Math.sin(globalSec * dSpd * 1.45 + u * Math.PI * 4.5 + shapeIdx * 0.7) * waveAmp * 0.7 +
            Math.cos(globalSec * dSpd * 2.25 - u * Math.PI * 7.0 + shapeIdx) * waveAmp * 0.3;
          if (k === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.lineTo(rightX, botY);
        ctx.lineTo(rx, botY);
        ctx.closePath();
      } else {
        const rad =
          shapeKind === 'rounded_rect'
            ? Math.min(
                sw * 0.5,
                shH * 0.5,
                sh.borderRadius != null ? sh.borderRadius : Math.min(28, sw * 0.2, shH * 0.2),
              )
            : 0;
        if (rad > 0) {
          ctx.roundRect(rx, ry, sw, shH, rad);
        } else {
          ctx.rect(rx, ry, sw, shH);
        }
      }
      ctx.clip();
    } else if (shapeKind === 'polygon' && Array.isArray(sh.points) && sh.points.length >= 3) {
      traceLayerPolygonWithDeform(ctx, sh, { boxW, boxH, scaleX, scaleY, isNormalized, globalSec });
      ctx.clip();
    } else if (shapeKind === 'star') {
      const rawSpikes =
        sh.spikes ??
        (typeof (sh as unknown as { points?: unknown }).points === 'number'
          ? (sh as unknown as { points: number }).points
          : undefined);
      const spikes =
        typeof rawSpikes === 'number' && Number.isFinite(rawSpikes) ? Math.max(3, Math.min(24, Math.round(rawSpikes))) : 5;
      const outer = Math.max(2, sr);
      const rawInner =
        typeof sh.innerRadius === 'number' && Number.isFinite(sh.innerRadius) && sh.innerRadius > 0
          ? sh.innerRadius * (isNormalized ? Math.min(boxW, boxH) : Math.min(Math.abs(scaleX), Math.abs(scaleY)))
          : outer * 0.45;
      const inner = Math.max(outer * 0.14, Math.min(outer * 0.86, rawInner));
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = (i * Math.PI) / spikes - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.clip();
    } else if (shapeKind === 'wedge') {
      const startDeg = typeof sh.startDeg === 'number' && Number.isFinite(sh.startDeg) ? sh.startDeg : undefined;
      const endDeg = typeof sh.endDeg === 'number' && Number.isFinite(sh.endDeg) ? sh.endDeg : undefined;
      const rawStart = startDeg !== undefined ? (startDeg * Math.PI) / 180 : (sh.startAngle ?? 0);
      const rawEnd = endDeg !== undefined ? (endDeg * Math.PI) / 180 : (sh.endAngle ?? Math.PI);
      const startRad =
        startDeg !== undefined ? rawStart : Math.abs(rawStart) > Math.PI * 2.05 ? (rawStart * Math.PI) / 180 : rawStart;
      const endRad =
        endDeg !== undefined ? rawEnd : Math.abs(rawEnd) > Math.PI * 2.05 ? (rawEnd * Math.PI) / 180 : rawEnd;
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, sr, startRad, endRad, Boolean(sh.anticlockwise));
      ctx.closePath();
      ctx.clip();
    }
  }

  if (Math.abs(motScale - 1) > 0.001) {
    ctx.scale(1 / motScale, 1 / motScale);
  }
  if (Math.abs(totalRot) > 0.0001) {
    ctx.rotate(-totalRot);
  }
  ctx.translate(-sx, -sy);
}

function drawArbitraryLayerShapes(
  ctx: CanvasRenderingContext2D,
  shapes: BlueprintCustomShape[],
  boxW: number,
  boxH: number,
  accent: string,
  localSec: number,
  globalSec: number,
  volumetricOpts?: VolumetricShadingOptions,
  clipDepth = 0,
): void {
  if (clipDepth > 4) return;
  const safeShapes = shapes
    .slice(0, 64)
    .map((sh, idx) => ({ sh, idx }))
    .sort((a, b) => (a.sh.zIndex ?? 0) - (b.sh.zIndex ?? 0) || a.idx - b.idx);

  // Bulletproof coordinate space detection:
  // 1) Normalized [-1..1]
  // 2) Percent [0..100] (only when coordinates clearly span positive 0..100 space, never shifting centered (0,0) shapes to corner!)
  // 3) Centered [-50..50] or [-100..100]
  let minCoordX = Infinity;
  let maxCoordX = -Infinity;
  let minCoordY = Infinity;
  let maxCoordY = -Infinity;
  let maxDim = 0;
  let hasTopLeftEdgeBand = false;
  let negativeAnchorCount = 0;
  for (const { sh } of safeShapes) {
    const x = sh.x ?? 0;
    const y = sh.y ?? 0;
    if (x < minCoordX) minCoordX = x;
    if (x > maxCoordX) maxCoordX = x;
    if (y < minCoordY) minCoordY = y;
    if (y > maxCoordY) maxCoordY = y;
    if (x < -2 || y < -2) negativeAnchorCount++;
    const kind = sh.kind || sh.type;
    if ((kind === 'rect' || kind === 'rounded_rect') && typeof sh.w === 'number' && typeof sh.h === 'number') {
      const rw = Math.abs(sh.w);
      const rh = Math.abs(sh.h);
      const halfSpanX = rw * 0.5;
      const halfSpanY = rh * 0.5;
      const shAnchor = (sh as { anchor?: string }).anchor;
      const isCenteredZeroToHundredSpan =
        (shAnchor === 'center' &&
          x - halfSpanX >= -15 &&
          x + halfSpanX <= 115 &&
          (x + halfSpanX > 54 || y + halfSpanY > 54)) ||
        (x >= 35 &&
          x - halfSpanX >= -5 &&
          x + halfSpanX <= 108 &&
          x + halfSpanX > 54 &&
          y >= -30 &&
          y <= 110) ||
        (y >= 35 &&
          y - halfSpanY >= -5 &&
          y + halfSpanY <= 108 &&
          y + halfSpanY > 54 &&
          x >= -30 &&
          x <= 110);
      if (
        isCenteredZeroToHundredSpan ||
        (shAnchor !== 'center' &&
          x >= -15 &&
          y >= -15 &&
          x + rw <= 125 &&
          y + rh <= 125 &&
          ((x <= 2 && y > 2 && y + rh > 52) ||
            (y <= 2 && x > 2 && x + rw > 52) ||
            (x <= 2 && y <= 2 && rw >= 35 && rh >= 10) ||
            (x >= 0 && y >= 0 && (x + rw > 54 || y + rh > 54))))
      ) {
        hasTopLeftEdgeBand = true;
      }
    }
    if (typeof sh.x2 === 'number') {
      if (sh.x2 < minCoordX) minCoordX = sh.x2;
      if (sh.x2 > maxCoordX) maxCoordX = sh.x2;
    }
    if (typeof sh.y2 === 'number') {
      if (sh.y2 < minCoordY) minCoordY = sh.y2;
      if (sh.y2 > maxCoordY) maxCoordY = sh.y2;
    }
    if (Array.isArray(sh.points)) {
      for (const pt of sh.points) {
        const ptx = Array.isArray(pt) ? pt[0] : pt.x;
        const pty = Array.isArray(pt) ? pt[1] : pt.y;
        if (ptx < minCoordX) minCoordX = ptx;
        if (ptx > maxCoordX) maxCoordX = ptx;
        if (pty < minCoordY) minCoordY = pty;
        if (pty > maxCoordY) maxCoordY = pty;
      }
    }
    maxDim = Math.max(
      maxDim,
      Math.abs(sh.w ?? 0),
      Math.abs(sh.h ?? 0),
      Math.abs(sh.outerRadius ?? sh.r ?? 0),
      Math.abs((sh.rx ?? 0) * 2),
      Math.abs((sh.ry ?? 0) * 2),
    );
  }
  const maxAbsCoord = Math.max(
    Math.abs(minCoordX),
    Math.abs(maxCoordX),
    Math.abs(minCoordY),
    Math.abs(maxCoordY),
  );
  const isNormalized = maxAbsCoord <= 1.25 && maxDim <= 2.2;
  const hasMeaningfulNegative = minCoordX < -2 || minCoordY < -2;
  const isGenuinelyCenteredNeg =
    hasMeaningfulNegative &&
    !hasTopLeftEdgeBand &&
    (negativeAnchorCount >= 2 || (maxCoordX <= 54 && maxCoordY <= 54));
  const usesPercentZeroToHundred =
    !isNormalized &&
    !isGenuinelyCenteredNeg &&
    (hasTopLeftEdgeBand ||
      maxCoordX > 52 ||
      maxCoordY > 52 ||
      (minCoordX >= 5 && minCoordY >= 5 && maxCoordX <= 105 && maxCoordY <= 105) ||
      (hasMeaningfulNegative && maxCoordX > 54));
  const usesCenteredHalfHundred =
    !isNormalized &&
    !usesPercentZeroToHundred &&
    maxAbsCoord <= 54 &&
    maxDim <= 108;

  // Backward-compatible top-left rect detection for 0..100 layer shapes (legacy centered rects untouched)
  let hasCenterAnchoredPctRect = false;
  let hasClearlyTopLeftPctRect = false;
  const isClearlyTopLeftPctRect = (sh: BlueprintCustomShape): boolean => {
    const kind = sh.kind || sh.type;
    if (kind !== 'rect' && kind !== 'rounded_rect') return false;
    if (typeof sh.w !== 'number' || typeof sh.h !== 'number') return false;
    const rw = Math.abs(sh.w);
    const rh = Math.abs(sh.h);
    if (rw <= 0 || rh <= 0) return false;
    const rx = sh.x ?? 0;
    const ry = sh.y ?? 0;
    const shAnchor = (sh as BlueprintCustomShape & { anchor?: string }).anchor;
    if (shAnchor === 'top_left') return true;
    if (shAnchor === 'center') return false;
    if (rx < -15 || ry < -15 || rx + rw > 125 || ry + rh > 125) return false;
    return (
      (rx <= 2 && rw >= 20) ||
      (ry <= 2 && rh >= 20) ||
      (rx >= 0 && rx - rw * 0.5 < -2) ||
      (ry >= 0 && ry - rh * 0.5 < -2) ||
      (ry >= 75 && rw >= 95 && rx >= -5 && rx <= 5) ||
      (ry + rh >= 96 && ry >= 10 && ry + rh * 0.5 < 94)
    );
  };
  const isLegacyCenteredPctRect = (sh: BlueprintCustomShape): boolean => {
    const kind = sh.kind || sh.type;
    if (kind !== 'rect' && kind !== 'rounded_rect') return false;
    if (typeof sh.w !== 'number' || typeof sh.h !== 'number') return false;
    const shAnchor = (sh as BlueprintCustomShape & { anchor?: string }).anchor;
    if (shAnchor === 'center') return true;
    if (shAnchor === 'top_left') return false;
    const rx = sh.x ?? 0;
    const ry = sh.y ?? 0;
    const rw = Math.abs(sh.w);
    const rh = Math.abs(sh.h);
    return (
      rx >= 15 &&
      ry >= 15 &&
      (rx + rw > 108 || ry + rh > 108) &&
      rx - rw * 0.5 >= -6 &&
      ry - rh * 0.5 >= -6 &&
      rx + rw * 0.5 <= 108 &&
      ry + rh * 0.5 <= 108
    );
  };
  if (usesPercentZeroToHundred) {
    for (const { sh } of safeShapes) {
      const kind = sh.kind || sh.type;
      if (kind !== 'rect' && kind !== 'rounded_rect') continue;
      if (typeof sh.w !== 'number' || typeof sh.h !== 'number') continue;
      if (isLegacyCenteredPctRect(sh)) {
        hasCenterAnchoredPctRect = true;
      }
      if (isClearlyTopLeftPctRect(sh)) {
        hasClearlyTopLeftPctRect = true;
      }
    }
  }
  const layerUsesTopLeftPctRects = usesPercentZeroToHundred && hasClearlyTopLeftPctRect;

  const scaleX = isNormalized
    ? boxW * 0.5
    : usesPercentZeroToHundred
      ? boxW / 100
      : usesCenteredHalfHundred
        ? boxW / 100
        : boxW / 200;
  const scaleY = isNormalized
    ? boxH * 0.5
    : usesPercentZeroToHundred
      ? boxH / 100
      : usesCenteredHalfHundred
        ? boxH / 100
        : boxH / 200;
  const offX = usesPercentZeroToHundred ? -boxW * 0.5 : 0;
  const offY = usesPercentZeroToHundred ? -boxH * 0.5 : 0;
  const dimScale = isNormalized ? Math.min(boxW, boxH) : Math.min(Math.abs(scaleX), Math.abs(scaleY));

  const layerAnchorById = new Map<string, { x: number; y: number }>();
  for (let i = 0; i < safeShapes.length; i++) {
    const sh = safeShapes[i].sh;
    const rawId = typeof sh?.id === 'string' ? sh.id.trim().toLowerCase() : '';
    if (!rawId) continue;
    const rawX = typeof sh.x === 'number' && Number.isFinite(sh.x) ? sh.x : typeof sh.x1 === 'number' && Number.isFinite(sh.x1) ? sh.x1 : typeof sh.cx === 'number' && Number.isFinite(sh.cx) ? sh.cx : 0;
    const rawY = typeof sh.y === 'number' && Number.isFinite(sh.y) ? sh.y : typeof sh.y1 === 'number' && Number.isFinite(sh.y1) ? sh.y1 : typeof sh.cy === 'number' && Number.isFinite(sh.cy) ? sh.cy : 0;
    const motA = evaluateLayerShapeMotion(sh, localSec, globalSec, Math.max(0.5, dimScale * 0.04));
    layerAnchorById.set(rawId, {
      x: offX + rawX * scaleX + motA.dx,
      y: offY + rawY * scaleY + motA.dy,
    });
  }

  let prevLayerShapeClip: LayerShapeClipSnapshot | null = null;

  for (let shapeIdx = 0; shapeIdx < safeShapes.length; shapeIdx++) {
    const { sh } = safeShapes[shapeIdx];
    const shapeKind = sh?.kind || sh?.type;
    if (!sh || typeof shapeKind !== 'string') {
      prevLayerShapeClip = null;
      continue;
    }
    const mot = evaluateLayerShapeMotion(sh, localSec, globalSec, Math.max(0.5, dimScale * 0.04));
    if (mot.alphaMul <= 0.01) {
      prevLayerShapeClip = null;
      continue;
    }

    ctx.save();
    const shapeBlendMode = normalizeBlueprintBlendMode(sh.blendMode);
    const prevGlobalCompositeOp = shapeBlendMode ? ctx.globalCompositeOperation : undefined;
    if (shapeBlendMode) {
      ctx.globalCompositeOperation = shapeBlendMode;
    }
    const restoreLayerShapeState = () => {
      if (typeof prevGlobalCompositeOp === 'string') {
        ctx.globalCompositeOperation = prevGlobalCompositeOp;
      }
      ctx.restore();
    };
    if (sh.clipToPrevious === true && prevLayerShapeClip) {
      applyPreviousLayerShapeClipInContainerSpace(ctx, prevLayerShapeClip, globalSec);
    }

    const rawLineStartX = typeof sh.x === 'number' && Number.isFinite(sh.x) ? sh.x : typeof sh.x1 === 'number' && Number.isFinite(sh.x1) ? sh.x1 : typeof sh.cx === 'number' && Number.isFinite(sh.cx) ? sh.cx : 0;
    const rawLineStartY = typeof sh.y === 'number' && Number.isFinite(sh.y) ? sh.y : typeof sh.y1 === 'number' && Number.isFinite(sh.y1) ? sh.y1 : typeof sh.cy === 'number' && Number.isFinite(sh.cy) ? sh.cy : 0;
    let effX = rawLineStartX;
    let effY = rawLineStartY;
    if (
      usesPercentZeroToHundred &&
      (shapeKind === 'rect' || shapeKind === 'rounded_rect') &&
      typeof sh.w === 'number' &&
      typeof sh.h === 'number'
    ) {
      const rw = Math.abs(sh.w);
      const rh = Math.abs(sh.h);
      const fitsTopLeft = effX >= -2 && effY >= -2 && effX + rw <= 106 && effY + rh <= 106;
      const useTopLeft =
        !isLegacyCenteredPctRect(sh) &&
        (isClearlyTopLeftPctRect(sh) || (layerUsesTopLeftPctRects && fitsTopLeft));
      if (useTopLeft) {
        effX += rw * 0.5;
        effY += rh * 0.5;
      }
    }
    const sx = offX + effX * scaleX + mot.dx;
    const sy = offY + effY * scaleY + mot.dy;
    const rawSwVal = sh.w ?? (typeof sh.rx === 'number' ? sh.rx * 2 : undefined);
    const rawShVal = sh.h ?? (typeof sh.ry === 'number' ? sh.ry * 2 : undefined);
    const sw = isNormalized
      ? clamp(rawSwVal ?? 0.25, 0.01, 2) * boxW
      : Math.max(1, (rawSwVal ?? 18) * Math.abs(scaleX));
    const shH = isNormalized
      ? clamp(rawShVal ?? 0.25, 0.01, 2) * boxH
      : Math.max(1, (rawShVal ?? 12) * Math.abs(scaleY));
    const rawRadiusVal =
      sh.outerRadius ??
      sh.r ??
      (shapeKind === 'star' && typeof sh.w === 'number' && typeof sh.h === 'number'
        ? Math.min(Math.abs(sh.w), Math.abs(sh.h)) * 0.5
        : undefined);
    const sr = isNormalized
      ? clamp(rawRadiusVal ?? 0.12, 0.005, 1) * Math.min(boxW, boxH)
      : Math.max(1, (rawRadiusVal ?? 10) * Math.min(Math.abs(scaleX), Math.abs(scaleY)));

    const baseOpacity = typeof sh.opacity === 'number' && Number.isFinite(sh.opacity) ? clamp(sh.opacity, 0, 1) : 1;
    ctx.globalAlpha *= baseOpacity * mot.alphaMul;
    ctx.translate(sx, sy);
    const rotDeg = typeof sh.rotation === 'number' && Number.isFinite(sh.rotation) ? sh.rotation : 0;
    const totalRot = (rotDeg * Math.PI) / 180 + mot.rotAddRad;
    if (Math.abs(totalRot) > 0.0001) {
      ctx.rotate(totalRot);
    }
    if (Math.abs(mot.scale - 1) > 0.001) {
      ctx.scale(mot.scale, mot.scale);
    }
    const currentClipSnapshot: LayerShapeClipSnapshot | null = isClipToPreviousSupportedKind(shapeKind)
      ? {
          sh,
          shapeKind,
          shapeIdx,
          sx,
          sy,
          sw,
          shH,
          sr,
          totalRot,
          motScale: mot.scale,
          scaleX,
          scaleY,
          boxW,
          boxH,
          isNormalized,
        }
      : null;

    // Zero heavy ctx.shadowBlur for 60 FPS lock across mobile devices
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;

    let fillStyle = buildLayerShapeFillStyle(ctx, sh, sw, shH, sr, accent);
    const hasLayerCustomGrad = Boolean(
      sh.fillGradient ||
        (sh as unknown as { gradient?: unknown }).gradient ||
        (sh.fill && typeof sh.fill === 'object'),
    );
    const isLayerFullBleed =
      (shapeKind === 'rect' || shapeKind === 'rounded_rect') &&
      Math.abs(sw) >= boxW * 0.78 &&
      Math.abs(shH) >= boxH * 0.55;
    const volHex =
      volumetricOpts?.enabled &&
      !hasLayerCustomGrad &&
      !isLayerFullBleed &&
      shapeKind !== 'text' &&
      shapeKind !== 'badge' &&
      shapeKind !== 'line' &&
      shapeKind !== 'arrow' &&
      shapeKind !== 'connector' &&
      shapeKind !== 'image' &&
      shapeKind !== 'ring' &&
      shapeKind !== 'arc'
        ? extractRepresentativeHexColor(
            typeof fillStyle === 'string'
              ? fillStyle
              : typeof sh.fill === 'string'
                ? sh.fill
                : undefined,
          )
        : undefined;
    const volW =
      shapeKind === 'circle' || shapeKind === 'star' || shapeKind === 'wedge'
        ? Math.max(4, sr * 2)
        : Math.max(4, Math.abs(sw));
    const volH =
      shapeKind === 'circle' || shapeKind === 'star' || shapeKind === 'wedge'
        ? Math.max(4, sr * 2)
        : Math.max(4, Math.abs(shH));
    if (volumetricOpts?.enabled && volHex) {
      fillStyle = createVolumetricDirectionalFill(ctx, {
        baseColor: volHex,
        x: -volW * 0.5,
        y: -volH * 0.5,
        w: volW,
        h: volH,
        lightDir: volumetricOpts.lightDir,
        isSpherical: shapeKind === 'circle' || shapeKind === 'ellipse',
        entityFlipX: volumetricOpts.entityFlipX,
      });
    }
    const rawStrokeW = sh.strokeWidth ?? sh.lineWidth;
    const rawStrokeOpacity = (sh as { strokeOpacity?: number }).strokeOpacity;
    const strokeExplicitlyDisabled =
      (typeof rawStrokeW === 'number' && rawStrokeW <= 0) ||
      (typeof rawStrokeOpacity === 'number' && rawStrokeOpacity <= 0.01) ||
      (typeof sh.stroke === 'string' && /^(none|transparent)$/i.test(sh.stroke.trim()));
    const strokeCol = strokeExplicitlyDisabled ? undefined : sanitizeUniversalBlueprintColor(sh.stroke, false);
    const lw = strokeExplicitlyDisabled ? 0 : clamp(rawStrokeW ?? 2, 0.5, 18);
    if (fillStyle) ctx.fillStyle = fillStyle;
    if (strokeCol && lw > 0) {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = lw;
      ctx.lineCap = sh.lineCap || 'round';
      ctx.lineJoin = 'round';
    }
    if (Array.isArray(sh.lineDash) && sh.lineDash.length > 0) {
      ctx.setLineDash(sh.lineDash);
    } else if (mot.strokeReveal < 0.999) {
      const dashLen = Math.max(40, (sw + shH + sr * 6) * 1.4);
      ctx.setLineDash([dashLen * mot.strokeReveal, dashLen]);
    }

    if ((shapeKind === 'path' || shapeKind === 'bezier') && sh.d && typeof Path2D !== 'undefined') {
      ctx.save();
      ctx.scale(scaleX, scaleY);
      const p2d = getCachedLayerPath2D(sh.d);
      if (!p2d) {
        prevLayerShapeClip = null;
        ctx.restore();
        restoreLayerShapeState();
        continue;
      }
      // Rebuild gradient in unscaled local path coordinate space so it is never double-scaled!
      const rawPathFill = sh.fill as unknown;
      const hasPathGrad = Boolean(
        sh.fillGradient ||
          (sh as unknown as { gradient?: unknown }).gradient ||
          (rawPathFill && typeof rawPathFill === 'object' && !Array.isArray(rawPathFill)),
      );
      let pathFillStyle = fillStyle;
      if (hasPathGrad) {
        const nums = sh.d.match(/[-+]?(?:\d*\.\d+|\d+)/g)?.map(Number).filter(Number.isFinite) || [];
        let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
        for (let ni = 0; ni + 1 < nums.length; ni += 2) {
          if (nums[ni] < pMinX) pMinX = nums[ni];
          if (nums[ni] > pMaxX) pMaxX = nums[ni];
          if (nums[ni + 1] < pMinY) pMinY = nums[ni + 1];
          if (nums[ni + 1] > pMaxY) pMaxY = nums[ni + 1];
        }
        const pw = Number.isFinite(pMinX) && pMaxX > pMinX ? pMaxX - pMinX : Math.max(4, sh.w ?? 20);
        const ph = Number.isFinite(pMinY) && pMaxY > pMinY ? pMaxY - pMinY : Math.max(4, sh.h ?? 20);
        const pcx = Number.isFinite(pMinX) && pMaxX > pMinX ? (pMinX + pMaxX) * 0.5 : 0;
        const pcy = Number.isFinite(pMinY) && pMaxY > pMinY ? (pMinY + pMaxY) * 0.5 : 0;
        pathFillStyle = buildLayerShapeFillStyle(ctx, sh, pw, ph, Math.max(pw, ph) * 0.5, accent, pcx, pcy);
        if (pathFillStyle) ctx.fillStyle = pathFillStyle;
      }
      if (pathFillStyle) {
        ctx.fill(p2d);
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      }
      if (strokeCol || !pathFillStyle) {
        if (!strokeCol) {
          ctx.strokeStyle = typeof pathFillStyle === 'string' ? pathFillStyle : accent;
          ctx.lineCap = sh.lineCap || 'round';
          ctx.lineJoin = 'round';
        }
        ctx.lineWidth = lw / Math.max(0.25, Math.min(Math.abs(scaleX), Math.abs(scaleY)));
        ctx.stroke(p2d);
      }
      prevLayerShapeClip = shapeKind === 'path' ? currentClipSnapshot : null;
      ctx.restore();
      restoreLayerShapeState();
      continue;
    }

    if (shapeKind === 'text' || shapeKind === 'badge') {
      const label = (sh.text || '').trim().normalize('NFC');
      if (label) {
        const fontPx = Math.max(
          11,
          Math.round(
            isNormalized
              ? clamp(sh.fontSize ?? 0.06, 0.02, 0.25) * Math.min(boxW, boxH)
              : clamp(sh.fontSize ?? 14, 6, 64) * Math.max(0.65, Math.min(2.8, Math.min(Math.abs(scaleX), Math.abs(scaleY)) * 0.95)),
          ),
        );
        const indicMetrics = computeIndicVerticalMetrics(label, fontPx, {
          basePillHeightMult: 1.75,
        });
        const weight = sh.fontWeight === 'normal' ? '600' : sh.fontWeight === 'extrabold' ? '900' : '800';
        const loadedCustomFam = ensureBlueprintFontLoaded(sh.fontFamily);
        const customFam = loadedCustomFam ? `"${loadedCustomFam}", ` : '';
        ctx.font = `${weight} ${fontPx}px ${customFam}"Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = sh.align || 'center';
        ctx.textBaseline = 'middle';
        if (shapeKind === 'badge') {
          const maxBadgeW = Math.max(64, boxW * 0.90);
          const tw = ctx.measureText(label).width;
          const explicitBadgeW =
            typeof sh.w === 'number' && Number.isFinite(sh.w) && sh.w > 0 ? Math.abs(sw) : undefined;
          const explicitBadgeH =
            typeof sh.h === 'number' && Number.isFinite(sh.h) && sh.h > 0 ? Math.abs(shH) : undefined;
          const { bw, bh } = computeCompactBadgeDimensions({
            textWidth: tw,
            fontPx,
            explicitW: explicitBadgeW,
            explicitH: explicitBadgeH,
            isIndic: indicMetrics.isIndic,
            pillMinHeight: indicMetrics.pillMinHeight,
            matraGuardPx: indicMetrics.matraGuardPx,
            maxBadgeW,
          });
          const br = Math.min(bh * 0.5, sh.borderRadius ?? bh * 0.45);
          ctx.beginPath();
          ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, br);
          if (fillStyle) ctx.fill();
          if (strokeCol) ctx.stroke();
          ctx.shadowBlur = 0;
          const badgeTextColor = sh.textColor || '#FFFFFF';
          ctx.fillStyle = badgeTextColor;
          const badgeTextStroke = resolveTextStrokeSpec({
            fontPx,
            textColor: badgeTextColor,
            strokeColor: sh.strokeColor,
            strokeWidth: sh.strokeColor ? sh.strokeWidth : undefined,
            textOutline: sh.textOutline,
          });
          const curBadgeTf = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
          const isBadgeMirroredX = Boolean(curBadgeTf && curBadgeTf.a < 0);
          if (isBadgeMirroredX) {
            ctx.save();
            ctx.scale(-1, 1);
          }
          const badgeAlign = sh.align || 'center';
          const badgePadX = Math.max(8, fontPx * 0.55);
          const badgeTextX =
            badgeAlign === 'left'
              ? -bw * 0.5 + badgePadX
              : badgeAlign === 'right'
                ? bw * 0.5 - badgePadX
                : 0;
          ctx.textAlign = badgeAlign;
          drawCrispTextWithStroke(
            ctx,
            label,
            badgeTextX,
            indicMetrics.middleBaselineOffsetY,
            Math.max(24, bw - badgePadX * (badgeAlign === 'center' ? 1 : 2)),
            badgeTextStroke,
          );
          if (isBadgeMirroredX) {
            ctx.restore();
          }
        } else {
          const textFillColor = sh.textColor || (typeof fillStyle === 'string' ? fillStyle : '#FFFFFF');
          ctx.fillStyle = textFillColor;
          const textStroke = resolveTextStrokeSpec({
            fontPx,
            textColor: textFillColor,
            strokeColor: sh.strokeColor || strokeCol || undefined,
            strokeWidth: sh.strokeWidth,
            textOutline: sh.textOutline,
          });
          drawCrispTextWithStroke(
            ctx,
            label,
            0,
            indicMetrics.middleBaselineOffsetY,
            Math.max(Math.abs(sw), boxW * 0.85),
            textStroke,
          );
        }
      }
      prevLayerShapeClip = null;
      restoreLayerShapeState();
      continue;
    }

    if (shapeKind === 'image' && (sh.src || sh.spriteSheet?.src)) {
      const resolvedSrc = sh.spriteSheet?.src?.trim() || sh.src?.trim() || '';
      const img = resolvedSrc ? getOrLoadLayerImage(resolvedSrc) : null;
      const drawBoxW = Math.max(4, Math.abs(sw));
      const drawBoxH = Math.max(4, Math.abs(shH));
      if (img) {
        ctx.save();
        const fitMode = sh.fit === 'cover' ? 'cover' : 'contain';
        if ((sh.borderRadius ?? 0) > 0) {
          const br = Math.min(drawBoxW * 0.5, drawBoxH * 0.5, sh.borderRadius ?? 0);
          ctx.beginPath();
          ctx.roundRect(-drawBoxW * 0.5, -drawBoxH * 0.5, drawBoxW, drawBoxH, br);
          ctx.clip();
        } else if (fitMode === 'cover') {
          ctx.beginPath();
          ctx.rect(-drawBoxW * 0.5, -drawBoxH * 0.5, drawBoxW, drawBoxH);
          ctx.clip();
        }
        const imgDims = getDecodedImageDimensions(img);
        const fullW = imgDims.width || drawBoxW;
        const fullH = imgDims.height || drawBoxH;
        const sheetClockSec = sh.spriteSheet?.useGlobalTime ? globalSec : localSec;
        const activeFrame = sh.spriteSheet
          ? resolveSpriteSheetFrame(sh.spriteSheet, fullW, fullH, sheetClockSec)
          : null;
        const iw = activeFrame ? activeFrame.sw : fullW;
        const ih = activeFrame ? activeFrame.sh : fullH;
        const imgAspect = iw / Math.max(1, ih);
        const boxAspect = drawBoxW / Math.max(1, drawBoxH);
        let dw = drawBoxW;
        let dh = drawBoxH;
        if (fitMode === 'contain') {
          if (imgAspect > boxAspect) dh = drawBoxW / imgAspect;
          else dw = drawBoxH * imgAspect;
        } else {
          if (imgAspect > boxAspect) dw = drawBoxH * imgAspect;
          else dh = drawBoxW / imgAspect;
        }
        if (sh.spriteSheet) {
          drawSpriteSheetFrame(ctx, img, sh.spriteSheet, fullW, fullH, sheetClockSec, -dw * 0.5, -dh * 0.5, dw, dh);
        } else {
          ctx.drawImage(img, -dw * 0.5, -dh * 0.5, dw, dh);
        }
        ctx.restore();
      } else if (sh.fill && fillStyle) {
        ctx.fillRect(-drawBoxW * 0.5, -drawBoxH * 0.5, drawBoxW, drawBoxH);
      }
      if (strokeCol) {
        ctx.strokeRect(-drawBoxW * 0.5, -drawBoxH * 0.5, drawBoxW, drawBoxH);
      }
      prevLayerShapeClip = null;
      restoreLayerShapeState();
      continue;
    }

    ctx.beginPath();
    if (shapeKind === 'circle') {
      ctx.arc(0, 0, sr, 0, Math.PI * 2);
    } else if (shapeKind === 'ring') {
      const innerR = Math.max(1, (sh.innerRadius ?? (sh.r ?? 10) * 0.62) * (isNormalized ? Math.min(boxW, boxH) : Math.min(Math.abs(scaleX), Math.abs(scaleY))));
      const clampedInnerR = Math.min(sr - 1, innerR);
      ctx.arc(0, 0, sr, 0, Math.PI * 2);
      // Explicit moveTo starts a clean inner subpath so stroking stacked rings never draws a stray chord line!
      ctx.moveTo(clampedInnerR, 0);
      ctx.arc(0, 0, clampedInnerR, 0, Math.PI * 2, true);
    } else if (shapeKind === 'ellipse') {
      ctx.ellipse(0, 0, sw * 0.5, shH * 0.5, 0, 0, Math.PI * 2);
    } else if (shapeKind === 'rect' || shapeKind === 'rounded_rect') {
      const rx = -sw * 0.5;
      const ry = -shH * 0.5;
      if (shapeKind === 'rect' && sh.surfaceDeform === 'liquid' && sw >= 12 && shH >= 6) {
        const dAmp = Math.max(0.1, Math.min(4, sh.deformAmp ?? 1));
        const dSpd = Math.max(0.2, Math.min(8, sh.deformSpeed ?? 2.4));
        const waveAmp = Math.max(1.2, Math.min(shH * 0.018 * dAmp, shH * 0.045, 14 * dAmp));
        const segs = Math.max(14, Math.min(48, Math.round(sw / 28)));
        const rightX = sw * 0.5;
        const botY = shH * 0.5;
        for (let k = 0; k <= segs; k++) {
          const u = k / segs;
          const x = rx + u * sw;
          const wy =
            ry +
            Math.sin(globalSec * dSpd * 1.45 + u * Math.PI * 4.5 + shapeIdx * 0.7) * waveAmp * 0.7 +
            Math.cos(globalSec * dSpd * 2.25 - u * Math.PI * 7.0 + shapeIdx) * waveAmp * 0.3;
          if (k === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.lineTo(rightX, botY);
        ctx.lineTo(rx, botY);
        ctx.closePath();
        if (fillStyle) {
          ctx.fill();
          ctx.shadowColor = 'transparent';
          ctx.shadowBlur = 0;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 0;
        }
        if (strokeCol) ctx.stroke();
        ctx.save();
        ctx.beginPath();
        for (let k = 0; k <= segs; k++) {
          const u = k / segs;
          const x = rx + u * sw;
          const wy =
            ry +
            Math.sin(globalSec * dSpd * 1.45 + u * Math.PI * 4.5 + shapeIdx * 0.7) * waveAmp * 0.7 +
            Math.cos(globalSec * dSpd * 2.25 - u * Math.PI * 7.0 + shapeIdx) * waveAmp * 0.3;
          if (k === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.strokeStyle = volumetricOpts?.crispEdges
          ? 'rgba(224, 242, 254, 0.56)'
          : 'rgba(224, 242, 254, 0.42)';
        ctx.lineWidth = Math.max(1.2, Math.min(2.6, shH * 0.008));
        ctx.stroke();
        drawLiquidWaterShimmerHighlights(ctx, {
          left: rx,
          top: ry,
          width: sw,
          height: shH,
          globalSec,
          deformSpeed: dSpd,
          seed: shapeIdx,
        });
        prevLayerShapeClip = currentClipSnapshot;
        ctx.restore();
        restoreLayerShapeState();
        continue;
      }
      if (volumetricOpts?.enabled && volHex && !sh.surfaceDeform && (Math.min(Math.abs(sw), Math.abs(shH)) >= 8)) {
        const shouldExtrudeLayerRect =
          (typeof sh.extrudeDepth === 'number' && sh.extrudeDepth > 0) ||
          /box|gift|altar|throne|building|house|temple|table|pedestal|pillar|chariot|vehicle|car|suv|desk|crate|chest|bench|shelf|counter|cabinet|monolith|cube|block|stage|podium/i.test(
            `${sh.id || ''} ${sh.partRole || ''}`,
          );
        if (shouldExtrudeLayerRect) {
          drawPseudo3dExtrusionPolygon(ctx, {
            x: rx,
            y: ry,
            w: sw,
            h: shH,
            baseColor: volHex,
            orbitDeg: volumetricOpts.orbitDeg,
            pitchDeg: volumetricOpts.pitchDeg,
            depthScale: typeof sh.extrudeDepth === 'number' ? sh.extrudeDepth : 1,
            strokeColor: strokeCol,
            strokeWidth: lw,
          });
          ctx.beginPath();
        }
      }
      const rad =
        shapeKind === 'rounded_rect'
          ? Math.min(
              sw * 0.5,
              shH * 0.5,
              sh.borderRadius != null ? sh.borderRadius : Math.min(28, sw * 0.2, shH * 0.2),
            )
          : 0;
      if (rad > 0) {
        ctx.roundRect(rx, ry, sw, shH, rad);
      } else {
        ctx.rect(rx, ry, sw, shH);
      }
    } else if (shapeKind === 'connector') {
      const fromKey = typeof sh.fromId === 'string' ? sh.fromId.trim().toLowerCase() : '';
      const toKey = typeof sh.toId === 'string' ? sh.toId.trim().toLowerCase() : '';
      const fromPt = fromKey ? layerAnchorById.get(fromKey) : undefined;
      const toPt = toKey ? layerAnchorById.get(toKey) : undefined;
      const connStroke = strokeCol || (typeof fillStyle === 'string' && fillStyle !== 'none' ? fillStyle : accent);
      if (fromPt && toPt) {
        drawDynamicAnchorConnector(ctx, {
          x1: fromPt.x - sx,
          y1: fromPt.y - sy,
          x2: toPt.x - sx,
          y2: toPt.y - sy,
          style: sh.connectorStyle || 'curved',
          stroke: connStroke,
          strokeWidth: lw,
          jitterAmp: sh.jitterAmp ?? 10,
          opacity: 1,
          globalSec,
          lineDash: sh.lineDash,
        });
      } else if (
        typeof sh.x2 === 'number' &&
        Number.isFinite(sh.x2) &&
        typeof sh.y2 === 'number' &&
        Number.isFinite(sh.y2)
      ) {
        drawDynamicAnchorConnector(ctx, {
          x1: 0,
          y1: 0,
          x2: (sh.x2 - rawLineStartX) * scaleX,
          y2: (sh.y2 - rawLineStartY) * scaleY,
          style: sh.connectorStyle || 'curved',
          stroke: connStroke,
          strokeWidth: lw,
          jitterAmp: sh.jitterAmp ?? 10,
          opacity: 1,
          globalSec,
          lineDash: sh.lineDash,
        });
      }
      prevLayerShapeClip = null;
      restoreLayerShapeState();
      continue;
    } else if (shapeKind === 'line' || shapeKind === 'arrow') {
      const hasExplicitX2 = typeof sh.x2 === 'number' && Number.isFinite(sh.x2);
      const hasExplicitY2 = typeof sh.y2 === 'number' && Number.isFinite(sh.y2);
      if (!hasExplicitX2 && !hasExplicitY2) {
        prevLayerShapeClip = null;
        restoreLayerShapeState();
        continue;
      }
      const endX = hasExplicitX2 ? sh.x2! : rawLineStartX;
      const endY = hasExplicitY2 ? sh.y2! : rawLineStartY;
      // Use the exact same `scaleX`/`scaleY` basis as `sx`/`sy` in both normalized (`0..1` -> `boxW*0.5`) and `0..100` space!
      const dx = (endX - rawLineStartX) * scaleX;
      const dy = (endY - rawLineStartY) * scaleY;
      if (Math.hypot(dx, dy) < 0.5) {
        prevLayerShapeClip = null;
        restoreLayerShapeState();
        continue;
      }
      ctx.moveTo(0, 0);
      ctx.lineTo(dx, dy);
      if (shapeKind === 'arrow') {
        const ang = Math.atan2(dy, dx);
        const hs = Math.max(6, (sh.headSize ?? 10) * Math.max(0.6, Math.min(2.2, Math.min(Math.abs(scaleX), Math.abs(scaleY)) * 0.25)));
        ctx.moveTo(dx, dy);
        ctx.lineTo(dx - Math.cos(ang - 0.5) * hs, dy - Math.sin(ang - 0.5) * hs);
        ctx.moveTo(dx, dy);
        ctx.lineTo(dx - Math.cos(ang + 0.5) * hs, dy - Math.sin(ang + 0.5) * hs);
      }
    } else if (shapeKind === 'bezier' && Array.isArray(sh.points) && sh.points.length >= 2) {
      const pts = sh.points.map((pt) => {
        const ptx = Array.isArray(pt) ? pt[0] : pt.x;
        const pty = Array.isArray(pt) ? pt[1] : pt.y;
        return {
          px: isNormalized ? (clamp(ptx, -1, 1) * boxW) / 2 : (ptx - (sh.x ?? 0)) * scaleX,
          py: isNormalized ? (clamp(pty, -1, 1) * boxH) / 2 : (pty - (sh.y ?? 0)) * scaleY,
        };
      });
      ctx.moveTo(pts[0].px, pts[0].py);
      if (pts.length === 2) {
        ctx.lineTo(pts[1].px, pts[1].py);
      } else if (pts.length === 3) {
        ctx.quadraticCurveTo(pts[1].px, pts[1].py, pts[2].px, pts[2].py);
      } else {
        for (let i = 1; i < pts.length - 1; i++) {
          const midX = (pts[i].px + pts[i + 1].px) * 0.5;
          const midY = (pts[i].py + pts[i + 1].py) * 0.5;
          ctx.quadraticCurveTo(pts[i].px, pts[i].py, midX, midY);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.px, last.py);
      }
    } else if (shapeKind === 'polygon' && Array.isArray(sh.points) && sh.points.length >= 3) {
      traceLayerPolygonWithDeform(ctx, sh, { boxW, boxH, scaleX, scaleY, isNormalized, globalSec });
    } else if (shapeKind === 'star') {
      const rawSpikes = sh.spikes ?? (typeof (sh as unknown as { points?: unknown }).points === 'number' ? (sh as unknown as { points: number }).points : undefined);
      const spikes = typeof rawSpikes === 'number' && Number.isFinite(rawSpikes) ? Math.max(3, Math.min(24, Math.round(rawSpikes))) : 5;
      const outer = Math.max(2, sr);
      const rawInner =
        typeof sh.innerRadius === 'number' && Number.isFinite(sh.innerRadius) && sh.innerRadius > 0
          ? sh.innerRadius * (isNormalized ? Math.min(boxW, boxH) : Math.min(Math.abs(scaleX), Math.abs(scaleY)))
          : outer * 0.45;
      const inner = Math.max(outer * 0.14, Math.min(outer * 0.86, rawInner));
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = (i * Math.PI) / spikes - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
    } else if (shapeKind === 'arc' || shapeKind === 'wedge') {
      const startDeg = typeof sh.startDeg === 'number' && Number.isFinite(sh.startDeg) ? sh.startDeg : undefined;
      const endDeg = typeof sh.endDeg === 'number' && Number.isFinite(sh.endDeg) ? sh.endDeg : undefined;
      const rawStart = startDeg !== undefined ? (startDeg * Math.PI) / 180 : (sh.startAngle ?? 0);
      const rawEnd = endDeg !== undefined ? (endDeg * Math.PI) / 180 : (sh.endAngle ?? Math.PI);
      const startRad = startDeg !== undefined ? rawStart : (Math.abs(rawStart) > Math.PI * 2.05 ? (rawStart * Math.PI) / 180 : rawStart);
      const endRad = endDeg !== undefined ? rawEnd : (Math.abs(rawEnd) > Math.PI * 2.05 ? (rawEnd * Math.PI) / 180 : rawEnd);
      if (shapeKind === 'wedge') ctx.moveTo(0, 0);
      ctx.arc(0, 0, sr, startRad, endRad, Boolean(sh.anticlockwise));
      if (shapeKind === 'wedge') ctx.closePath();
    }

    if (fillStyle && shapeKind !== 'line' && shapeKind !== 'arrow') {
      const normalizedLayerBlend = normalizeBlueprintBlendMode(sh.blendMode);
      const inlineLayerAlpha = (() => {
        const colStr = typeof fillStyle === 'string' ? fillStyle : typeof sh.fill === 'string' ? sh.fill : '';
        const m = colStr.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([0-9]*\.?[0-9]+)\s*\)/i);
        if (m) {
          const a = Number(m[1]);
          if (Number.isFinite(a)) return Math.max(0, Math.min(1, a));
        }
        const hx = colStr.trim().replace(/^#/, '');
        if (hx.length === 8) {
          const a = parseInt(hx.slice(6, 8), 16) / 255;
          if (Number.isFinite(a)) return Math.max(0, Math.min(1, a));
        }
        return 1;
      })();
      const layerShapeId = String(
        (sh as BlueprintCustomShape & { id?: string; name?: string }).id ||
          (sh as BlueprintCustomShape & { name?: string }).name ||
          '',
      );
      const isExplicitSourceOverLayer = String(sh.blendMode || '').trim().toLowerCase() === 'source-over';
      const effLayerAlpha = baseOpacity * inlineLayerAlpha;
      const isSoftBlendMode = normalizedLayerBlend === 'screen' || normalizedLayerBlend === 'lighter';
      const isMatteSmokeLayer =
        /(?:smoke|soot|ash|shadow|shade|umbra|silhouette)/i.test(layerShapeId) &&
        !isSoftBlendMode;
      const isCloudOrGlowNamed =
        !isExplicitSourceOverLayer &&
        !isMatteSmokeLayer &&
        /(?:cloud|mist|fog|haze|glow|aura|halo|orb|beam|steam|nebula|aurora|bloom|light|sun_ray|ray|flare)/i.test(
          layerShapeId,
        );
      const maxGlowRadPx = shapeKind === 'circle' ? sr : Math.max(sw * 0.5, shH * 0.5);
      const isSoftLayerAmbientGlow = Boolean(
        (shapeKind === 'circle' || shapeKind === 'ellipse') &&
          !hasLayerCustomGrad &&
          !strokeCol &&
          !sh.surfaceDeform &&
          typeof fillStyle === 'string' &&
          !isMatteSmokeLayer &&
          ((isSoftBlendMode && effLayerAlpha < 0.65) ||
            (isCloudOrGlowNamed && effLayerAlpha < 0.78) ||
            (!isExplicitSourceOverLayer && shapeKind === 'ellipse' && effLayerAlpha <= 0.45 && maxGlowRadPx >= 18)),
      );
      if (isSoftLayerAmbientGlow && typeof fillStyle === 'string') {
        const glowHex = extractRepresentativeHexColor(fillStyle) || cssColorToHex6(fillStyle);
        const cleanH = glowHex ? glowHex.replace('#', '') : '';
        const gR = cleanH.length === 6 ? parseInt(cleanH.slice(0, 2), 16) : NaN;
        const gG = cleanH.length === 6 ? parseInt(cleanH.slice(2, 4), 16) : NaN;
        const gB = cleanH.length === 6 ? parseInt(cleanH.slice(4, 6), 16) : NaN;
        if (Number.isFinite(gR) && Number.isFinite(gG) && Number.isFinite(gB)) {
          const glowAlphaCap =
            typeof volumetricOpts?.maxGlowAlpha === 'number' && Number.isFinite(volumetricOpts.maxGlowAlpha)
              ? clamp(volumetricOpts.maxGlowAlpha, 0.05, 1)
              : 1;
          const clampedLayerStopAlpha = Math.min(glowAlphaCap, inlineLayerAlpha);
          const rxGlow = shapeKind === 'circle' ? Math.max(1, sr) : Math.max(1, sw * 0.5);
          const ryGlow = shapeKind === 'circle' ? Math.max(1, sr) : Math.max(1, shH * 0.5);
          const softGrad = ctx.createRadialGradient(0, 0, Math.max(0.5, rxGlow * 0.04), 0, 0, rxGlow);
          softGrad.addColorStop(0, `rgba(${gR}, ${gG}, ${gB}, ${clampedLayerStopAlpha.toFixed(3)})`);
          softGrad.addColorStop(0.38, `rgba(${gR}, ${gG}, ${gB}, ${(clampedLayerStopAlpha * 0.46).toFixed(3)})`);
          softGrad.addColorStop(0.75, `rgba(${gR}, ${gG}, ${gB}, ${(clampedLayerStopAlpha * 0.13).toFixed(3)})`);
          softGrad.addColorStop(1, `rgba(${gR}, ${gG}, ${gB}, 0)`);
          ctx.save();
          if (shapeKind === 'ellipse' && Math.abs(ryGlow - rxGlow) > 0.5) {
            ctx.scale(1, ryGlow / rxGlow);
          }
          ctx.fillStyle = softGrad;
          ctx.beginPath();
          ctx.arc(0, 0, rxGlow, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fill();
        }
      } else if (shapeKind === 'ring') {
        ctx.fill('evenodd');
      } else {
        ctx.fill();
      }
      // Prevent duplicate shadow/crescent artifact when stroking filled shapes with shadowBlur
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      if (
        volumetricOpts?.enabled &&
        !volumetricOpts?.crispEdges &&
        volHex &&
        !isSoftLayerAmbientGlow &&
        !sh.surfaceDeform &&
        !/shadow|shade|umbra|silhouette/i.test(layerShapeId) &&
        effLayerAlpha >= 0.72 &&
        (shapeKind === 'circle' || shapeKind === 'ellipse') &&
        Math.max(volW, volH) >= 18
      ) {
        ctx.save();
        if (shapeKind === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(2, sr), 0, Math.PI * 2);
          ctx.clip();
        } else {
          ctx.beginPath();
          ctx.ellipse(0, 0, Math.max(2, volW * 0.5), Math.max(2, volH * 0.5), 0, 0, Math.PI * 2);
          ctx.clip();
        }
        drawCrispDirectionalRimEdge(ctx, {
          cx: 0,
          cy: 0,
          radiusX: volW * 0.5,
          radiusY: volH * 0.5,
          rimColor: volumetricOpts.rimColor,
          intensity: (volumetricOpts.rimIntensity ?? 0.55) * 0.65,
          lightDir: volumetricOpts.lightDir,
          entityFlipX: volumetricOpts.entityFlipX,
          shape: 'ellipse',
        });
        ctx.restore();
      }
    }
    if (
      strokeCol ||
      shapeKind === 'line' ||
      shapeKind === 'arrow' ||
      ((shapeKind === 'bezier' || shapeKind === 'arc') && !fillStyle)
    ) {
      if (!strokeCol) {
        ctx.strokeStyle = typeof fillStyle === 'string' ? fillStyle : accent;
        ctx.lineWidth = lw;
      }
      ctx.stroke();
    }
    if (clipDepth < 4 && sh.clipMask && Array.isArray(sh.clipChildren) && sh.clipChildren.length > 0) {
      ctx.save();
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      let hasMaskPath = false;
      let clippedPath2d = false;
      if (shapeKind === 'rect' || shapeKind === 'rounded_rect' || shapeKind === 'circle' || shapeKind === 'ellipse' || shapeKind === 'polygon' || shapeKind === 'star' || shapeKind === 'wedge' || shapeKind === 'ring') {
        hasMaskPath = true;
      } else if (shapeKind === 'path' && sh.d) {
        const maskP2d = getCachedLayerPath2D(sh.d);
        if (maskP2d) {
          const safeScaleX = Math.abs(scaleX) > 1e-4 ? scaleX : 1;
          const safeScaleY = Math.abs(scaleY) > 1e-4 ? scaleY : 1;
          ctx.scale(safeScaleX, safeScaleY);
          ctx.clip(maskP2d);
          ctx.scale(1 / safeScaleX, 1 / safeScaleY);
          clippedPath2d = true;
        }
      }
      if (hasMaskPath || clippedPath2d) {
        if (hasMaskPath) {
          if (shapeKind === 'ring') ctx.clip('evenodd');
          else ctx.clip();
        }
        let avgDistOrigin = 0;
        let avgDistParent = 0;
        for (const ch of sh.clipChildren) {
          const cxCh = typeof ch.x === 'number' ? ch.x : 0;
          const cyCh = typeof ch.y === 'number' ? ch.y : 0;
          avgDistOrigin += Math.hypot(cxCh, cyCh);
          avgDistParent += Math.hypot(cxCh - effX, cyCh - effY);
        }
        const useParentSpace = Math.hypot(effX, effY) > 0.05 && avgDistParent < avgDistOrigin;
        ctx.save();
        if (useParentSpace) {
          ctx.translate(-offX - effX * scaleX, -offY - effY * scaleY);
        } else {
          ctx.translate(-offX, -offY);
        }
        drawArbitraryLayerShapes(
          ctx,
          sh.clipChildren.slice(0, 24),
          boxW,
          boxH,
          accent,
          localSec,
          globalSec,
          volumetricOpts,
          clipDepth + 1,
        );
        ctx.restore();
      }
      ctx.restore();
    }
    const validPolygonClip =
      shapeKind !== 'polygon' || (Array.isArray(sh.points) && sh.points.length >= 3);
    prevLayerShapeClip =
      shapeKind !== 'path' && validPolygonClip ? currentClipSnapshot : null;
    restoreLayerShapeState();
  }
}

function wrapLayerCalloutLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4,
): string[] {
  const words = text.normalize('NFC').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        lines.push(rest);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

/**
 * Renders arbitrary depth-sorted `shot.layers[]` within `[zMin, zMax)` for the Hybrid Uncapped Engine.
 * Supports shapes, gradients, glow orbs, HUD-safe multiline text callouts, and sprite/image overlays with parallax & easing.
 */
export interface StageEntityAnchorRect {
  x: number;
  y: number;
  topY: number;
  bottomY: number;
  halfW: number;
}

export function drawBlueprintCustomLayers(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  layers?: BlueprintCustomLayerSpec[];
  zMin: number;
  zMax: number;
  camFrame: CinematicCameraFrame;
  sceneProgress: number;
  localSec?: number;
  globalSec: number;
  accent: string;
  foregroundOpacity?: number;
  entityAnchors?: Map<string, StageEntityAnchorRect>;
  volumetricOpts?: VolumetricShadingOptions;
}): void {
  const {
    ctx,
    width,
    height,
    layers,
    zMin,
    zMax,
    camFrame,
    sceneProgress,
    localSec = sceneProgress * 4,
    globalSec,
    accent,
    foregroundOpacity = 1,
    entityAnchors,
    volumetricOpts,
  } = params;
  if (!Array.isArray(layers) || layers.length === 0) return;

  const bandLayers = layers
    .map((l, idx) => ({
      layer: l,
      normZ:
        l && typeof l.zDepth === 'number' && Number.isFinite(l.zDepth)
          ? clamp(l.zDepth, -999, 999)
          : idx,
    }))
    .filter((entry) => Boolean(entry.layer) && entry.normZ >= zMin && entry.normZ < zMax)
    .sort((a, b) => a.normZ - b.normZ);
  if (bandLayers.length === 0) return;

  const minDim = Math.min(width, height);
  const isPortrait = height > width;
  const safeTopY = height * (isPortrait ? 0.14 : 0.13);
  const safeBottomY = height * (isPortrait ? 0.72 : 0.77);

  for (const { layer, normZ } of bandLayers) {
    const baseOpacity = clamp(layer.opacity ?? 1, 0, 1);
    const isDiagramOrSubjectLayer =
      normZ >= 0 || layer.kind === 'shapes' || layer.kind === 'text_callout' || layer.kind === 'image';
    const effectiveOpacity = isDiagramOrSubjectLayer ? baseOpacity * foregroundOpacity : baseOpacity;
    if (effectiveOpacity <= 0.01) continue;

    const motion = layer.motion;
    const eased = evaluateBlueprintEasing(sceneProgress, motion?.easing || 'ease_in_out');
    const pFactor = clamp(
      layer.parallaxSpeed ??
        layer.parallaxFactor ??
        (normZ < 0 ? 0.45 : normZ >= 50 ? camFrame.fgParallaxMultiplier : 1.0),
      -2.0,
      3.0,
    );

    const driftX = (motion?.driftX ?? 0) * width * eased;
    const driftY = (motion?.driftY ?? 0) * height * eased;
    const bobY = motion?.bobAmp
      ? Math.sin(globalSec * (motion.bobFreq ?? 2.2) + normZ) * minDim * clamp(motion.bobAmp, 0, 0.12)
      : 0;

    const attachKey = typeof layer.attachTo === 'string' ? layer.attachTo.trim().toLowerCase() : '';
    const attachedAnchor = attachKey && entityAnchors ? entityAnchors.get(attachKey) : undefined;

    const baseX = clamp(layer.x ?? 0.5, -0.5, 1.5) * width;
    const baseY = clamp(layer.y ?? 0.5, -0.5, 1.5) * height;
    // Unified 2.5D/3D multi-plane pan, zoom & rotation around camera focal pivot:
    // locks seamlessly with `cameraKeyframes` (`x`, `y`, `zoom`, `rotationDeg`) while preserving depth parallax!
    const zoomDelta = camFrame.stageScale - 1;
    const lockToStageCamera = Boolean(camFrame.hasCameraKeyframes && Math.abs(pFactor - 1) < 0.05);
    const planeZoomScale = attachedAnchor
      ? 1
      : lockToStageCamera
        ? clamp(camFrame.stageScale, 0.6, 3.6)
        : clamp(1 + zoomDelta * pFactor * (camFrame.hasCameraKeyframes ? 1.0 : 1.15), 0.6, 3.6);
    const pivotPullX = (baseX - camFrame.pivotX) * (planeZoomScale - 1);
    const pivotPullY = (baseY - camFrame.pivotY) * (planeZoomScale - 1);
    const orbitShiftX = attachedAnchor ? 0 : (camFrame.orbitParallaxX || 0) * pFactor;
    const tiltShiftY = attachedAnchor ? 0 : (camFrame.tiltParallaxY || 0) * pFactor;
    let cx = attachedAnchor
      ? attachedAnchor.x + (layer.offsetX ?? 0) * width + driftX
      : baseX + camFrame.offsetX * (lockToStageCamera ? 1 : pFactor) + orbitShiftX + pivotPullX + driftX;
    let cy = attachedAnchor
      ? (layer.kind === 'text_callout'
          ? attachedAnchor.topY - Math.round(minDim * 0.04)
          : attachedAnchor.y) +
        (layer.offsetY ?? 0) * height +
        driftY +
        bobY
      : baseY + camFrame.offsetY * (lockToStageCamera ? 1 : pFactor) + tiltShiftY + pivotPullY + driftY + bobY;

    const scaleFrom = motion?.scaleFrom ?? layer.scale ?? 1;
    const scaleTo = motion?.scaleTo ?? scaleFrom;
    const activeScale = clamp((scaleFrom + (scaleTo - scaleFrom) * eased) * planeZoomScale, 0.1, 4.5);
    const rotRad =
      (((layer.rotation ?? 0) * Math.PI) / 180) +
      (motion?.rotateSpeed ? globalSec * motion.rotateSpeed : 0);

    const boxW = clamp(layer.w ?? 0.5, 0.05, 2.0) * width;
    const boxH = clamp(layer.h ?? 0.5, 0.05, 2.0) * height;

    // HUD safe-zone guardrail for foreground callouts (skipped during explicit cameraKeyframes close-up zooms on non-callout layers)
    const enforceSafeZone =
      Boolean(attachedAnchor) ||
      (layer.zDepth >= 0 &&
        (layer.safeZone === true ||
          (layer.kind === 'text_callout' && layer.safeZone !== false)));
    if (enforceSafeZone) {
      const halfPadY = Math.min(height * 0.14, (boxH * activeScale) * 0.25);
      cy = clamp(cy, safeTopY + halfPadY, safeBottomY - halfPadY);
      cx = clamp(cx, width * 0.08, width * 0.92);
    }

    ctx.save();
    ctx.globalAlpha *= effectiveOpacity;
    if (layer.blendMode) {
      ctx.globalCompositeOperation = layer.blendMode;
    }
    // Lightweight mobile-safe Depth-of-Field blur (downscale/upscale offscreen pass, zero ctx.filter!)
    const layerDofPx =
      normZ < 0 ? camFrame.dofBlurBgPx : normZ >= 50 && layer.kind !== 'text_callout' ? camFrame.dofBlurFgPx : 0;
    const isBackgroundWrapLayer =
      normZ < 0 &&
      !attachedAnchor &&
      !enforceSafeZone &&
      layer.kind !== 'text_callout' &&
      boxW >= width * 0.55 &&
      Math.abs((camFrame.offsetX || 0) + (camFrame.orbitParallaxX || 0)) > 1;

    const renderLayerBody = (drawCtx: CanvasRenderingContext2D) => {
      drawCtx.save();
      if (!attachedAnchor && Math.abs(camFrame.rotationRad) > 0.0001) {
        drawCtx.translate(camFrame.pivotX, camFrame.pivotY);
        drawCtx.rotate(camFrame.rotationRad);
        drawCtx.translate(-camFrame.pivotX, -camFrame.pivotY);
      }
      if (isBackgroundWrapLayer) {
        const spanW = Math.max(width, boxW * activeScale);
        const shiftX = cx - baseX;
        const wrappedX = computeWrappedParallaxOffsetPx(shiftX, spanW);
        for (let tileIdx = 0; tileIdx <= 2; tileIdx++) {
          const tileLeft = wrappedX + tileIdx * spanW;
          if (tileLeft > width * 1.25 || tileLeft + spanW < -width * 0.25) continue;
          drawCtx.save();
          drawCtx.translate(baseX + tileLeft, cy);
          if (tileIdx % 2 === 1) {
            drawCtx.scale(-1, 1);
          }
          if (Math.abs(rotRad) > 0.0001) {
            drawCtx.rotate(rotRad);
          }
          drawCtx.scale(activeScale, activeScale);
          drawLayerContentOnCtx(drawCtx);
          drawCtx.restore();
        }
      } else {
        drawCtx.translate(cx, cy);
        if (Math.abs(rotRad) > 0.0001) {
          drawCtx.rotate(rotRad);
        }
        drawCtx.scale(activeScale, activeScale);
        drawLayerContentOnCtx(drawCtx);
      }
      drawCtx.restore();
    };
    const drawLayerContentOnCtx = (ctx: CanvasRenderingContext2D) => {

    if (layer.kind === 'glow_orb') {
      const r = Math.max(4, Math.min(boxW, boxH) * 0.5);
      const c0 = sanitizeUniversalBlueprintColor(layer.colors?.[0], false) || sanitizeUniversalBlueprintColor(accent, false) || '#F59E0B';
      const c1 = sanitizeUniversalBlueprintColor(layer.colors?.[1], true) || 'rgba(0,0,0,0)';
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      try {
        grad.addColorStop(0, c0);
        grad.addColorStop(1, c1);
      } catch {
        grad.addColorStop(0, '#F59E0B');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (layer.kind === 'gradient') {
      const grad = ctx.createLinearGradient(0, -boxH * 0.5, 0, boxH * 0.5);
      const safeAccent = sanitizeUniversalBlueprintColor(accent, false) || '#F59E0B';
      const rawStops = layer.colors && layer.colors.length >= 2 ? layer.colors : [safeAccent, 'rgba(0,0,0,0)'];
      const validStops = rawStops
        .map((col) => sanitizeUniversalBlueprintColor(col, true))
        .filter((c): c is string => Boolean(c));
      const stops = validStops.length >= 2 ? validStops : [safeAccent, 'rgba(0,0,0,0)'];
      stops.forEach((col, i) => {
        try {
          grad.addColorStop(i / Math.max(1, stops.length - 1), col);
        } catch {
          // skip invalid color stop
        }
      });
      ctx.fillStyle = grad;
      ctx.fillRect(-boxW * 0.5, -boxH * 0.5, boxW, boxH);
    } else if (layer.kind === 'shapes' && Array.isArray(layer.shapes)) {
      drawArbitraryLayerShapes(
        ctx,
        layer.shapes,
        boxW,
        boxH,
        accent,
        localSec,
        globalSec,
        normZ < 0 ? undefined : volumetricOpts,
      );
    } else if (layer.kind === 'image' && layer.imageUrl) {
      const img = getOrLoadLayerImage(layer.imageUrl);
      if (img) {
        const fitMode = (layer as unknown as { fit?: string }).fit === 'cover' ? 'cover' : 'contain';
        const imgDims = getDecodedImageDimensions(img);
        const aspect = imgDims.width / Math.max(1, imgDims.height);
        const boxAspect = boxW / Math.max(1, boxH);
        let drawW = boxW;
        let drawH = boxH;
        if (fitMode === 'cover') {
          ctx.save();
          ctx.beginPath();
          ctx.rect(-boxW * 0.5, -boxH * 0.5, boxW, boxH);
          ctx.clip();
          if (aspect > boxAspect) drawW = boxH * aspect;
          else drawH = boxW / aspect;
          ctx.drawImage(img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
          ctx.restore();
        } else {
          if (aspect > boxAspect) drawH = boxW / aspect;
          else drawW = boxH * aspect;
          ctx.drawImage(img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
        }
      }
    } else if (layer.kind === 'text_callout' && layer.text) {
      // Dynamic font auto-scaling proportional to callout container & text length when fontSizeNorm is not explicitly set
      const trimmedText = layer.text.trim();
      const autoScaleNorm = (() => {
        if (typeof layer.fontSizeNorm === 'number' && Number.isFinite(layer.fontSizeNorm)) {
          return clamp(layer.fontSizeNorm, 0.016, 0.11);
        }
        const charLen = Math.max(1, trimmedText.length);
        const targetBoxPx = Math.min(boxW * 0.86, width * 0.84);
        const approxByWidth = (targetBoxPx / Math.max(4, Math.min(22, charLen * 0.68))) / Math.max(1, minDim);
        const approxByHeight = (boxH * 0.42) / Math.max(1, minDim);
        const shortBoost = charLen <= 14 ? 0.056 : charLen <= 28 ? 0.045 : 0.036;
        return clamp(Math.min(Math.max(shortBoost, approxByWidth * 0.72), Math.max(shortBoost, approxByHeight)), 0.026, 0.085);
      })();
      const fontPx = Math.round(minDim * autoScaleNorm);
      const weight = layer.fontWeight === 'normal' ? '600' : layer.fontWeight === 'extrabold' ? '900' : '800';
      ctx.font = `${weight} ${fontPx}px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif`;
      const padX = Math.round(minDim * clamp(layer.paddingNorm ?? 0.022, 0.008, 0.06));
      const basePadY = Math.round(padX * 0.65);
      const indicMetrics = computeIndicVerticalMetrics(layer.text, fontPx, {
        baseLineHeightMult: 1.28,
        basePadY,
      });
      const padY = indicMetrics.padY;
      const maxTextW = Math.max(80, Math.min(boxW, width * 0.84) - padX * 2);
      const lines = wrapLayerCalloutLines(ctx, layer.text, maxTextW, 4);
      const lineHeight = indicMetrics.lineHeight;
      const measuredMaxW = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);
      const cardW = Math.min(maxTextW + padX * 2, measuredMaxW + padX * 2);
      const cardH = lines.length * lineHeight + padY * 2 + (indicMetrics.isIndic ? indicMetrics.matraGuardPx * 2 : 0);

      if (layer.bgColor || layer.borderColor) {
        ctx.save();
        const cardRadius = Math.min(22, cardH * 0.32);
        if (layer.bgColor) {
          // Soft 0-blur drop shadow pass behind callout card (60 FPS safe)
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          ctx.beginPath();
          ctx.roundRect(-cardW * 0.5, -cardH * 0.5 + 4, cardW, cardH, cardRadius);
          ctx.fill();
          ctx.fillStyle = layer.bgColor;
          ctx.beginPath();
          ctx.roundRect(-cardW * 0.5, -cardH * 0.5, cardW, cardH, cardRadius);
          ctx.fill();
        }
        if (layer.borderColor) {
          ctx.strokeStyle = layer.borderColor;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-cardW * 0.5, -cardH * 0.5, cardW, cardH, cardRadius);
          ctx.stroke();
        }
        ctx.restore();
      }

      const calloutTextColor = layer.textColor || '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = calloutTextColor;
      const calloutStroke = resolveTextStrokeSpec({
        fontPx,
        textColor: calloutTextColor,
        strokeColor: layer.strokeColor,
        strokeWidth: layer.strokeWidth,
        textOutline: layer.textOutline,
        autoContrastOnBusyBg: !layer.bgColor,
      });
      ctx.shadowBlur = 0;
      const startY = -((lines.length - 1) * lineHeight) * 0.5 + indicMetrics.middleBaselineOffsetY;
      lines.forEach((line, idx) => {
        drawCrispTextWithStroke(ctx, line, 0, startY + idx * lineHeight, maxTextW, calloutStroke);
      });
    }
    };

    if (layerDofPx > 0.45) {
      renderWithMobileSafeBlur(ctx, width, height, layerDofPx, renderLayerBody);
    } else {
      renderLayerBody(ctx);
    }

    ctx.restore();
  }
}

/**
 * Applies optional unrestricted per-shot color grading from `shot.customOverride.colorGrade`.
 */
export function drawCustomColorGradeOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  colorGrade?: BlueprintShotCustomOverride['colorGrade'],
): void {
  if (!colorGrade) return;
  ctx.save();
  if (typeof colorGrade.warmth === 'number' && Math.abs(colorGrade.warmth) > 0.01) {
    const w = clamp(colorGrade.warmth, -1, 1);
    ctx.fillStyle =
      w > 0
        ? `rgba(255, 168, 76, ${(w * 0.16).toFixed(3)})`
        : `rgba(82, 168, 255, ${(Math.abs(w) * 0.16).toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  }
  if (colorGrade.tintHex && typeof colorGrade.tintOpacity === 'number' && colorGrade.tintOpacity > 0.01) {
    ctx.globalAlpha = clamp(colorGrade.tintOpacity, 0, 0.45);
    ctx.fillStyle = colorGrade.tintHex;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1;
  }
  if (typeof colorGrade.vignetteOpacity === 'number' && colorGrade.vignetteOpacity > 0.01) {
    const vAlpha = clamp(colorGrade.vignetteOpacity, 0, 0.65);
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      Math.min(width, height) * 0.25,
      width * 0.5,
      height * 0.48,
      Math.max(width, height) * 0.72,
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(2,6,18,${vAlpha.toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}

// ============================================================================
// Studio-Grade Cinema Polish & Universal Procedural Primitive Helpers
// ============================================================================

/**
 * Multi-layer studio ground contact shadow (ambient-occlusion core + diffused penumbra)
 * planted flush on `footY`, softening and shrinking cleanly with airborne altitude.
 */
export interface ResolvedLightDirectionVector {
  angleDeg: number;
  /** Unit light source direction X (`cos(rad)`, +1 = light from right, -1 = light from left) */
  lx: number;
  /** Unit light source direction Y (`sin(rad)`, -1 = light from top, +1 = light from bottom) */
  ly: number;
  /** Horizontal cast-shadow skew factor opposite the light source */
  shadowSkewX: number;
  /** Horizontal contact-shadow offset ratio opposite the light source */
  shadowOffsetXRatio: number;
  /** True when explicitly authored via `lightDirection` or `lightDirectionDeg` */
  hasExplicit: boolean;
}

/**
 * Pure directional lighting resolver (`shot.lightDirectionDeg` or `shot.lightDirection`).
 * Convention: 0° = right, 90° = bottom, 180° = left, 270° = top, 225° = top-left (studio default).
 */
export function resolveLightDirectionVector(shot?: {
  lightDirection?: number | string;
  lightDirectionDeg?: number;
  lighting?: {
    lightDirection?: number | string;
    lightDirectionDeg?: number;
  };
}): ResolvedLightDirectionVector {
  const defaultDeg = 225;
  let angleDeg = defaultDeg;
  let hasExplicit = false;

  const rawDeg = shot?.lightDirectionDeg ?? shot?.lighting?.lightDirectionDeg;
  const rawDir = shot?.lightDirection ?? shot?.lighting?.lightDirection;

  if (typeof rawDeg === 'number' && Number.isFinite(rawDeg)) {
    angleDeg = ((rawDeg % 360) + 360) % 360;
    hasExplicit = true;
  } else if (typeof rawDir === 'number' && Number.isFinite(rawDir)) {
    angleDeg = ((rawDir % 360) + 360) % 360;
    hasExplicit = true;
  } else if (typeof rawDir === 'string' && rawDir.trim()) {
    const key = rawDir.trim().toLowerCase().replace(/[\s-]+/g, '_');
    const cardinalMap: Record<string, number> = {
      right: 0,
      east: 0,
      bottom_right: 45,
      br: 45,
      bottom: 90,
      south: 90,
      bottom_left: 135,
      bl: 135,
      left: 180,
      west: 180,
      top_left: 225,
      tl: 225,
      top: 270,
      north: 270,
      overhead: 270,
      top_right: 315,
      tr: 315,
    };
    if (key in cardinalMap) {
      angleDeg = cardinalMap[key];
      hasExplicit = true;
    } else {
      const parsedNum = Number(key.replace(/deg$/i, ''));
      if (Number.isFinite(parsedNum)) {
        angleDeg = ((parsedNum % 360) + 360) % 360;
        hasExplicit = true;
      }
    }
  }

  const rad = (angleDeg * Math.PI) / 180;
  const lx = Number(Math.cos(rad).toFixed(4));
  const ly = Number(Math.sin(rad).toFixed(4));
  return {
    angleDeg: Number(angleDeg.toFixed(1)),
    lx,
    ly,
    shadowSkewX: Number((-lx * 0.42).toFixed(4)),
    shadowOffsetXRatio: Number((-lx * 0.24).toFixed(4)),
    hasExplicit,
  };
}

/**
 * Multi-layer studio ground contact shadow (ambient-occlusion core + diffused penumbra)
 * planted flush on `footY`, softening and shrinking cleanly with airborne altitude,
 * and subtly skewing/shifting opposite `lightDirectionDeg` when directional light is authored.
 */
const fxGradientCache = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasGradient>>();
const MAX_FX_GRAD_CACHE_PER_CTX = 40;

function getOrCacheFxGradient(
  ctx: CanvasRenderingContext2D,
  key: string,
  build: () => CanvasGradient,
): CanvasGradient {
  let map = fxGradientCache.get(ctx);
  if (!map) {
    map = new Map<string, CanvasGradient>();
    fxGradientCache.set(ctx, map);
  }
  const hit = map.get(key);
  if (hit) {
    map.delete(key);
    map.set(key, hit);
    return hit;
  }
  const created = build();
  if (map.size >= MAX_FX_GRAD_CACHE_PER_CTX) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, created);
  return created;
}

export function drawStudioGroundContactShadow(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    footY: number;
    radiusX: number;
    radiusY: number;
    opacityMultiplier?: number;
    altitudeRatio?: number;
    isDaylight?: boolean;
    lightDir?: ResolvedLightDirectionVector;
    /** Optional warm/cool grounding tint (defaults to cool slate at night, neutral in daylight) */
    shadowTint?: 'neutral' | 'cool' | 'warm';
  },
): void {
  const {
    x,
    footY,
    radiusX,
    radiusY,
    opacityMultiplier = 1,
    altitudeRatio = 0,
    isDaylight = true,
    lightDir,
    shadowTint,
  } = opts;
  const alt = clamp(altitudeRatio, 0, 1);
  const alphaBase = clamp(opacityMultiplier, 0, 1.35) * (1 - alt * 0.72);
  if (alphaBase <= 0.015 || radiusX <= 2) return;

  const rx = Math.max(4, radiusX * (1 - alt * 0.3));
  const ry = Math.max(2, radiusY * (1 - alt * 0.24));
  const shiftX = lightDir?.hasExplicit ? rx * lightDir.shadowOffsetXRatio : 0;
  const skewX = lightDir?.hasExplicit ? lightDir.shadowSkewX * 0.55 : 0;

  const resolvedTint = shadowTint ?? (isDaylight ? 'neutral' : 'cool');
  const shadowRgb =
    resolvedTint === 'cool' ? '6, 10, 22' : resolvedTint === 'warm' ? '18, 10, 4' : '0, 0, 0';
  const peakRaw = clamp((isDaylight ? 0.44 : 0.56) * alphaBase, 0, 0.68);
  const peakAlpha = Math.max(0.02, Math.round(peakRaw * 50) / 50);

  const grad = getOrCacheFxGradient(ctx, `cshad:${shadowRgb}:${peakAlpha.toFixed(2)}`, () => {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(${shadowRgb}, ${peakAlpha.toFixed(3)})`);
    g.addColorStop(0.42, `rgba(${shadowRgb}, ${(peakAlpha * 0.76).toFixed(3)})`);
    g.addColorStop(0.76, `rgba(${shadowRgb}, ${(peakAlpha * 0.28).toFixed(3)})`);
    g.addColorStop(1, `rgba(${shadowRgb}, 0)`);
    return g;
  });

  ctx.save();
  // Single unified soft feathered contact shadow scaled from cached unit gradient (zero per-frame allocations)
  ctx.translate(x + shiftX, footY);
  if (Math.abs(skewX) > 0.005) {
    ctx.transform(1, 0, skewX, 1, 0, 0);
  }
  ctx.scale(rx, ry);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Subtle directional studio rim-light highlight around an entity's silhouette
 * driven by `lightDirectionDeg` when authored (defaults to soft top-left studio key light).
 */
export function drawStudioRimHighlight(
  ctx: CanvasRenderingContext2D,
  opts: {
    cx: number;
    cy: number;
    radiusX: number;
    radiusY: number;
    rimColor: string;
    intensity?: number;
    lightDir?: ResolvedLightDirectionVector;
    /** Horizontal flip sign of entity local space (+1 or -1) so world light direction stays consistent */
    entityFlipX?: number;
  },
): void {
  const { cx, cy, radiusX, radiusY, rimColor, intensity = 0.65, lightDir, entityFlipX = 1 } = opts;
  const k = clamp(intensity, 0, 1.5);
  if (k <= 0.02 || radiusX <= 4 || radiusY <= 4) return;
  const flipSign = entityFlipX < 0 ? -1 : 1;
  const focusX = lightDir?.hasExplicit
    ? cx + lightDir.lx * flipSign * radiusX * 0.56
    : cx - radiusX * 0.42;
  const focusY = lightDir?.hasExplicit
    ? cy + lightDir.ly * radiusY * 0.56
    : cy - radiusY * 0.48;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = clamp(0.18 * k, 0, 0.34);
  const rimGrad = ctx.createRadialGradient(
    focusX,
    focusY,
    Math.min(radiusX, radiusY) * 0.1,
    cx,
    cy,
    Math.max(radiusX, radiusY) * 1.12,
  );
  rimGrad.addColorStop(0, rimColor);
  rimGrad.addColorStop(0.55, 'rgba(255,255,255,0)');
  rimGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = rimGrad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, radiusX * 1.08, radiusY * 1.08, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Renders subtle directional environmental light spill & rim-light edge tint on characters
 * near glowing hazards (fire_patch, molotov, muzzle_flash) or active cool hazards (lightning, blue zone wall).
 * Strictly capped to subtle 0.15..0.28 opacity in `screen` mode so character art stays crisp.
 */
export function drawEnvironmentalRimSpill(
  ctx: CanvasRenderingContext2D,
  opts: {
    cx: number;
    cy: number;
    radiusX: number;
    radiusY: number;
    color: string;
    opacity: number;
    /** Local directional side of light source (-1 = left edge, +1 = right edge, 0 = ambient wrap) */
    lightDirX?: number;
  },
): void {
  const { cx, cy, radiusX, radiusY, color, opacity, lightDirX = 0 } = opts;
  const effAlpha = clamp(opacity, 0, 0.28);
  if (effAlpha <= 0.02 || radiusX <= 4 || radiusY <= 4) return;

  const rgb = parseFxColorRgb(color) || [255, 168, 76];
  const rgbStr = `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`;
  const dirClamped = clamp(lightDirX, -1, 1);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Directional rim-edge sheen kept strictly inside the character body flank (no oversized outer oval aura!)
  const bodyRx = radiusX * 0.92;
  const bodyRy = radiusY * 0.92;
  const focusX = cx + dirClamped * bodyRx * 0.65;
  const focusY = cy - bodyRy * 0.16;
  const outerR = Math.max(bodyRx, bodyRy);
  const spillGrad = ctx.createRadialGradient(
    focusX,
    focusY,
    Math.min(bodyRx, bodyRy) * 0.06,
    cx + dirClamped * bodyRx * 0.16,
    cy,
    outerR,
  );
  spillGrad.addColorStop(0, `rgba(${rgbStr}, ${(effAlpha * 0.72).toFixed(3)})`);
  spillGrad.addColorStop(0.45, `rgba(${rgbStr}, ${(effAlpha * 0.28).toFixed(3)})`);
  spillGrad.addColorStop(1, `rgba(${rgbStr}, 0)`);

  ctx.fillStyle = spillGrad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, bodyRx, bodyRy, 0, 0, Math.PI * 2);
  ctx.fill();
  // Zero unclipped outer ellipse stroke — silhouette-locked spill only (no detached arcs in air!)
  ctx.restore();
}

function parseFxColorRgb(raw?: string): [number, number, number] | null {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim();
  const hex6 = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s);
  if (hex6) {
    const h = hex6[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const hex3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (hex3) {
    const h = hex3[1];
    return [
      parseInt(h[0] + h[0], 16),
      parseInt(h[1] + h[1], 16),
      parseInt(h[2] + h[2], 16),
    ];
  }
  const rgba = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(?:0|1|0?\.\d+|\d+(?:\.\d+)?%?))?\s*\)$/i.exec(s);
  if (rgba) {
    return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])];
  }
  return null;
}

/**
 * Safely converts `#RGB`, `#RGBA`, `#RRGGBB`, `#RRGGBBAA`, `rgb(...)`, `rgba(...)`, or `transparent`
 * into a valid `rgba(r, g, b, a)` CSS color string for `CanvasGradient.addColorStop`.
 * Falls back to `rgba(255, 255, 255, alpha)` on unparseable inputs so concatenations like
 * `rgb(228, 162, 131)2c` can never throw a DOMException.
 */
export function withAlpha(color: string, alpha: number): string {
  const safeAlpha = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 1;
  const aStr = Number(safeAlpha.toFixed(3)).toString();
  if (typeof color !== 'string') {
    return `rgba(255, 255, 255, ${aStr})`;
  }
  const s = color.trim();
  if (!s) {
    return `rgba(255, 255, 255, ${aStr})`;
  }
  if (/^transparent$/i.test(s)) {
    return 'rgba(0, 0, 0, 0)';
  }
  // Handle short #RGBA (4 hex digits) cleanly alongside #RGB/#RRGGBB/#RRGGBBAA/rgb/rgba
  const hex4 = /^#([0-9a-f]{4})$/i.exec(s);
  if (hex4) {
    const h = hex4[1];
    return `rgba(${parseInt(h[0] + h[0], 16)}, ${parseInt(h[1] + h[1], 16)}, ${parseInt(h[2] + h[2], 16)}, ${aStr})`;
  }
  const rgb = parseFxColorRgb(s);
  if (!rgb) {
    return `rgba(255, 255, 255, ${aStr})`;
  }
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `rgba(${clamp(rgb[0])}, ${clamp(rgb[1])}, ${clamp(rgb[2])}, ${aStr})`;
}

/**
 * Extracts a scene's horizon mist color and dominant sky light tint (warm golden vs cool moonlight/azure)
 * directly from `shot.canvasGradient` stops with safe fallbacks.
 */
export function deriveSkyLightPalette(
  canvasGradient: { stops?: Array<{ offset?: number; color: string }> } | string[] | undefined,
  fallbackRimColor: string,
  isDaylight: boolean,
): { horizonColor: string; dominantLightColor: string; isWarmSky: boolean } {
  const rawColors: string[] = Array.isArray(canvasGradient)
    ? canvasGradient
    : Array.isArray(canvasGradient?.stops)
      ? canvasGradient.stops.map((st) => st?.color).filter((c): c is string => typeof c === 'string')
      : [];
  const stops = rawColors.filter((c) => typeof c === 'string' && c.trim().length > 0);
  const topStop = stops.length > 0 ? stops[0] : undefined;
  const horizonStop =
    stops.length >= 3
      ? stops[stops.length - 2]
      : stops.length === 2
        ? stops[1]
        : stops[0];

  const topRgb = parseFxColorRgb(topStop);
  const horizonRgb = parseFxColorRgb(horizonStop);
  const sampleRgb = horizonRgb || topRgb || parseFxColorRgb(fallbackRimColor);

  let isWarmSky = false;
  if (sampleRgb) {
    const [r, g, b] = sampleRgb;
    isWarmSky = r >= 130 && r > b + 20 && (g >= 75 || r > b + 45);
  } else {
    isWarmSky = isDaylight;
  }

  // Blend the horizon/sky hue gently toward luminous warm sunlight or crisp cool moonlight/sky
  const targetRgb: [number, number, number] = isWarmSky ? [255, 226, 168] : [196, 228, 255];
  const baseRgb: [number, number, number] = sampleRgb || (isDaylight ? [240, 246, 255] : [147, 197, 253]);
  const mix = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);
  const domR = mix(baseRgb[0], targetRgb[0], 0.52);
  const domG = mix(baseRgb[1], targetRgb[1], 0.52);
  const domB = mix(baseRgb[2], targetRgb[2], 0.52);
  const toHex2 = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  const dominantLightColor = `#${toHex2(domR)}${toHex2(domG)}${toHex2(domB)}`;
  const horizonColor = horizonStop || fallbackRimColor || (isDaylight ? '#E2E8F0' : '#1E293B');

  return { horizonColor, dominantLightColor, isWarmSky };
}

/**
 * Renders subtle inter-plane atmospheric depth haze separating far background planes
 * from midground characters and foreground props/framing.
 * When `horizonColor` is provided (e.g. from `shot.canvasGradient`), tints the mist band
 * cleanly with the scene's own horizon palette at low opacity (0.08..0.16).
 */
export function resolveAtmosphericHazeBudget(opts: {
  depthHazeAlpha: number;
  isDaylight: boolean;
  plane: 'far_to_mid' | 'mid_to_fg';
  maxHazeAlpha?: number;
  disableScreenHaze?: boolean;
  contrastPreserve?: boolean;
}): { effAlpha: number; screenWashAlpha: number } {
  const {
    depthHazeAlpha,
    isDaylight,
    plane,
    maxHazeAlpha,
    disableScreenHaze = false,
    contrastPreserve = false,
  } = opts;
  let alpha = clamp(depthHazeAlpha, 0, 0.45);
  if (typeof maxHazeAlpha === 'number' && Number.isFinite(maxHazeAlpha)) {
    alpha = Math.min(alpha, clamp(maxHazeAlpha, 0, 0.45));
  }
  if (contrastPreserve) {
    alpha = Math.min(alpha, isDaylight ? 0.16 : 0.085);
  }
  if (alpha <= 0.005) return { effAlpha: 0, screenWashAlpha: 0 };

  const mult = plane === 'far_to_mid' ? 1.0 : 0.62;
  let effAlpha = clamp(alpha * mult, 0, 0.24);
  if (typeof maxHazeAlpha === 'number' && Number.isFinite(maxHazeAlpha)) {
    effAlpha = Math.min(effAlpha, clamp(maxHazeAlpha, 0, 0.24));
  }
  if (effAlpha <= 0.004) return { effAlpha: 0, screenWashAlpha: 0 };

  let screenWashAlpha = 0;
  if (!disableScreenHaze && !(contrastPreserve && !isDaylight) && plane === 'far_to_mid' && effAlpha > 0.02) {
    screenWashAlpha = clamp(effAlpha * 0.48, 0, 0.12);
    if (contrastPreserve) {
      screenWashAlpha *= 0.52;
    }
    if (typeof maxHazeAlpha === 'number' && Number.isFinite(maxHazeAlpha)) {
      screenWashAlpha = Math.min(screenWashAlpha, clamp(maxHazeAlpha * 0.48, 0, 0.12));
    }
  }
  return { effAlpha, screenWashAlpha };
}

export function drawStudioAtmosphericDepthHaze(
  ctx: CanvasRenderingContext2D,
  opts: {
    width: number;
    height: number;
    depthHazeAlpha: number;
    rimColor: string;
    isDaylight: boolean;
    plane: 'far_to_mid' | 'mid_to_fg';
    horizonColor?: string;
    maxHazeAlpha?: number;
    disableScreenHaze?: boolean;
    contrastPreserve?: boolean;
  },
): void {
  const {
    width,
    height,
    depthHazeAlpha,
    rimColor,
    isDaylight,
    plane,
    horizonColor,
    maxHazeAlpha,
    disableScreenHaze = false,
    contrastPreserve = false,
  } = opts;
  const { effAlpha, screenWashAlpha } = resolveAtmosphericHazeBudget({
    depthHazeAlpha,
    isDaylight,
    plane,
    maxHazeAlpha,
    disableScreenHaze,
    contrastPreserve,
  });
  if (effAlpha <= 0.004) return;

  ctx.save();
  const grad = ctx.createLinearGradient(0, height * 0.14, 0, height * 0.92);
  const parsedHorizon = parseFxColorRgb(horizonColor);
  const hazeBase = parsedHorizon
    ? `${parsedHorizon[0]}, ${parsedHorizon[1]}, ${parsedHorizon[2]}`
    : isDaylight
      ? '240, 246, 255'
      : '15, 23, 48';
  grad.addColorStop(0, `rgba(${hazeBase}, ${(effAlpha * 0.16).toFixed(3)})`);
  grad.addColorStop(0.52, `rgba(${hazeBase}, ${(effAlpha * 0.92).toFixed(3)})`);
  grad.addColorStop(0.84, `rgba(${hazeBase}, ${(effAlpha * 0.44).toFixed(3)})`);
  grad.addColorStop(1, `rgba(${hazeBase}, 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  if (screenWashAlpha > 0.004) {
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = screenWashAlpha;
    const horizonGlow = ctx.createRadialGradient(
      width * 0.5,
      height * 0.56,
      width * 0.05,
      width * 0.5,
      height * 0.56,
      Math.max(width, height) * 0.64,
    );
    horizonGlow.addColorStop(0, horizonColor || rimColor);
    horizonGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = horizonGlow;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}

/**
 * Renders soft animated diagonal volumetric light shafts matching the sky's dominant light source
 * when `lighting.volumetricLayers > 0`. Automatically scales gently when an explicit lightingMood
 * already draws shafts so scenes never wash out.
 */
/**
 * Resolves volumetric light shaft origin & diagonal travel vector from `shot.lightDirectionDeg`
 * (`lightDir`) when explicitly authored, preserving legacy warm/cool sky defaults otherwise.
 */
export function resolveVolumetricShaftOrigin(
  width: number,
  height: number,
  isWarmSky: boolean,
  lightDir?: ResolvedLightDirectionVector,
): {
  sourceX: number;
  sourceY: number;
  slantDir: number;
  slantSpanScale: number;
  topStartFrac: number;
} {
  if (lightDir?.hasExplicit) {
    const lx = clamp(lightDir.lx, -1, 1);
    const ly = clamp(lightDir.ly, -1, 1);
    const sourceX = clamp(width * (0.5 + lx * 0.42), width * 0.06, width * 0.94);
    const sourceY = clamp(
      height * (ly > 0.25 ? 0.14 + ly * 0.18 : 0.04 + Math.max(0, ly + 1) * 0.05),
      height * 0.03,
      height * 0.34,
    );
    const slantDir = lx >= 0 ? -1 : 1;
    const slantSpanScale = Math.max(0.08, Math.abs(lx) * 0.36);
    const topStartFrac = clamp(sourceX / Math.max(1, width) - 0.30, 0.02, 0.68);
    return { sourceX, sourceY, slantDir, slantSpanScale, topStartFrac };
  }
  return {
    sourceX: isWarmSky ? width * 0.78 : width * 0.24,
    sourceY: height * 0.04,
    slantDir: isWarmSky ? -1 : 1,
    slantSpanScale: 0.28,
    topStartFrac: isWarmSky ? 0.32 : 0.04,
  };
}

export function drawVolumetricLightShafts(
  ctx: CanvasRenderingContext2D,
  opts: {
    width: number;
    height: number;
    volumetricLayers: number;
    globalSec: number;
    lightColor: string;
    isWarmSky: boolean;
    hasExplicitMoodShafts?: boolean;
    glowIntensity?: number;
    lightDir?: ResolvedLightDirectionVector;
  },
): void {
  const layers = Math.max(0, Math.min(6, Math.round(opts.volumetricLayers)));
  if (layers <= 0) return;

  const {
    width,
    height,
    globalSec,
    lightColor,
    isWarmSky,
    hasExplicitMoodShafts = false,
    glowIntensity = 1.0,
    lightDir,
  } = opts;
  const rgb = parseFxColorRgb(lightColor) || (isWarmSky ? [255, 224, 158] : [186, 224, 255]);
  const rgbStr = `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`;
  const glowMul = clamp(Number.isFinite(glowIntensity) ? glowIntensity : 1.0, 0.35, 1.85);
  const intensityScale = (hasExplicitMoodShafts ? 0.72 : 1.0) * glowMul;

  const shaftOrigin = resolveVolumetricShaftOrigin(width, height, isWarmSky, lightDir);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Soft upper-sky source bloom anchoring the directional shafts
  const { sourceX, sourceY, slantDir, slantSpanScale, topStartFrac } = shaftOrigin;
  const sourceBloom = ctx.createRadialGradient(
    sourceX,
    sourceY,
    width * 0.02,
    sourceX,
    sourceY,
    Math.max(width, height) * 0.62,
  );
  sourceBloom.addColorStop(0, `rgba(${rgbStr}, ${Math.min(0.32, 0.20 * intensityScale).toFixed(3)})`);
  sourceBloom.addColorStop(0.55, `rgba(${rgbStr}, ${Math.min(0.14, 0.07 * intensityScale).toFixed(3)})`);
  sourceBloom.addColorStop(1, `rgba(${rgbStr}, 0)`);
  ctx.fillStyle = sourceBloom;
  ctx.fillRect(0, 0, width, height);

  // Feathered elliptical light shafts that fade smoothly to 0 on all sides (no hard diagonal polygon edges)
  for (let i = 0; i < layers; i++) {
    const frac = layers === 1 ? 0.5 : i / (layers - 1);
    const drift = Math.sin(globalSec * (0.34 + i * 0.07) + i * 1.45) * width * 0.028;
    const breath = 0.78 + 0.22 * Math.sin(globalSec * 0.55 + i * 1.9);
    const topX = width * (topStartFrac + frac * 0.64) + drift;
    const botX = topX + slantDir * width * (slantSpanScale + frac * 0.14);
    const shaftH = height * (0.76 + (i % 2) * 0.14);
    const midX = (topX + botX) * 0.5;
    const midY = shaftH * 0.36;
    const dx = botX - topX;
    const dy = shaftH;
    const beamLen = Math.hypot(dx, dy) * 0.62;
    const beamAngle = Math.atan2(dy, dx);
    const beamHalfWidth = width * (0.11 + (i % 3) * 0.036);

    const peakAlpha = clamp((0.105 - i * 0.01) * breath * intensityScale, 0.035, 0.16);
    ctx.save();
    ctx.translate(midX, midY);
    ctx.rotate(beamAngle);
    ctx.scale(beamLen, beamHalfWidth);
    const beamGrad = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1);
    beamGrad.addColorStop(0, `rgba(${rgbStr}, ${peakAlpha.toFixed(3)})`);
    beamGrad.addColorStop(0.42, `rgba(${rgbStr}, ${(peakAlpha * 0.48).toFixed(3)})`);
    beamGrad.addColorStop(0.76, `rgba(${rgbStr}, ${(peakAlpha * 0.12).toFixed(3)})`);
    beamGrad.addColorStop(1, `rgba(${rgbStr}, 0)`);
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Renders subtle animated horizontal ripple glint bands across a `surfaceDeform: "liquid"`
 * water band (deterministic, zero per-frame gradient allocations, zero filter overhead).
 */
export function drawLiquidWaterShimmerHighlights(
  ctx: CanvasRenderingContext2D,
  opts: {
    left: number;
    top: number;
    width: number;
    height: number;
    globalSec: number;
    deformSpeed?: number;
    seed?: number;
    tintColor?: string;
  },
): void {
  const { left, top, width, height, globalSec, deformSpeed = 2.4, seed = 0, tintColor } = opts;
  const absW = Math.abs(width);
  const absH = Math.abs(height);
  if (absW < 24 || absH < 12) return;

  const rgb = parseFxColorRgb(tintColor) || [224, 244, 255];
  const rgbStr = `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`;
  const rowCount = Math.max(4, Math.min(8, Math.round(absH / 38)));

  ctx.save();
  ctx.lineCap = 'round';
  for (let r = 0; r < rowCount; r++) {
    const depthFrac = (r + 0.65) / (rowCount + 0.4);
    const y = top + absH * (0.09 + depthFrac * 0.78);
    const shimmerCount = r < 3 ? 3 : 2;
    const rowFade = (1 - depthFrac * 0.65) * 0.22;
    const baseLineW = Math.max(1.1, Math.min(2.6, absH * 0.0085 * (1 - depthFrac * 0.35)));

    for (let s = 0; s < shimmerCount; s++) {
      const hSeed = (r + 1) * 3.17 + (s + 1) * 5.41 + seed * 1.73;
      const baseFrac = ((s + 0.35 + ((r * 0.37) % 1)) % 1) * 0.84 + 0.08;
      const driftPx = Math.sin(globalSec * deformSpeed * 0.52 + hSeed) * Math.min(28, absW * 0.032);
      const cx = left + absW * baseFrac + driftPx;
      const halfLen = Math.max(10, Math.min(absW * 0.14, (22 + ((r * 13 + s * 17) % 34)) * (1 - depthFrac * 0.32)));
      const pulse = 0.55 + 0.45 * Math.sin(globalSec * deformSpeed * 1.15 + hSeed * 1.4);
      const alpha = clamp(rowFade * pulse, 0.04, 0.24);

      // Zero-allocation tapered 2-stroke glint (soft outer span + crisp bright core)
      ctx.strokeStyle = `rgba(${rgbStr}, ${(alpha * 0.42).toFixed(3)})`;
      ctx.lineWidth = baseLineW * 1.25;
      ctx.beginPath();
      ctx.moveTo(cx - halfLen, y);
      ctx.lineTo(cx + halfLen, y);
      ctx.stroke();

      ctx.strokeStyle = `rgba(${rgbStr}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = baseLineW * 0.85;
      ctx.beginPath();
      ctx.moveTo(cx - halfLen * 0.48, y);
      ctx.lineTo(cx + halfLen * 0.48, y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Draws a faint, soft wavy vertical reflection directly inside a liquid water band
 * beneath a nearby glowing prop (e.g. diya / flame) or a `walkOnWater` character.
 */
export function drawWaterSurfaceReflection(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    waterTopY: number;
    waterBottomY: number;
    anchorY: number;
    widthPx: number;
    heightPx: number;
    color: string;
    globalSec: number;
    waveSpeed?: number;
    intensity?: number;
    kind: 'prop_glow' | 'character';
  },
): void {
  const {
    x,
    waterTopY,
    waterBottomY,
    anchorY,
    widthPx,
    heightPx,
    color,
    globalSec,
    waveSpeed = 2.4,
    intensity = 0.22,
    kind,
  } = opts;
  const bandH = waterBottomY - waterTopY;
  if (bandH <= 8 || widthPx <= 4 || heightPx <= 4 || intensity <= 0.01) return;

  const rgb = parseFxColorRgb(color) || (kind === 'prop_glow' ? [255, 206, 108] : [200, 224, 248]);
  const rgbStr = `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`;
  const startY = Math.max(waterTopY + 1, Math.min(waterBottomY - 6, anchorY));
  const maxRefH = Math.min(heightPx, waterBottomY - startY - 2);
  if (maxRefH <= 6) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x - widthPx * 1.9, waterTopY, widthPx * 3.8, bandH);
  ctx.clip();

  if (kind === 'prop_glow') {
    ctx.globalCompositeOperation = 'screen';
    // Soft ambient radial glow on the water surface right under the diya/lamp
    const surfacePool = ctx.createRadialGradient(
      x,
      startY + maxRefH * 0.12,
      2,
      x,
      startY + maxRefH * 0.22,
      Math.max(widthPx * 1.25, maxRefH * 0.55),
    );
    surfacePool.addColorStop(0, `rgba(${rgbStr}, ${(intensity * 0.85).toFixed(3)})`);
    surfacePool.addColorStop(0.55, `rgba(${rgbStr}, ${(intensity * 0.34).toFixed(3)})`);
    surfacePool.addColorStop(1, `rgba(${rgbStr}, 0)`);
    ctx.fillStyle = surfacePool;
    ctx.beginPath();
    ctx.ellipse(x, startY + maxRefH * 0.16, widthPx * 1.25, Math.max(6, maxRefH * 0.32), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wavy horizontal reflection ribbons stretching smoothly downward
  const slices = kind === 'prop_glow' ? 6 : 7;
  for (let k = 0; k < slices; k++) {
    const t = (k + 0.5) / slices;
    const sy = startY + t * maxRefH;
    const waveShift = Math.sin(globalSec * waveSpeed * 1.65 + t * 8.5 + x * 0.04) * (2.5 + t * 5.2);
    const sliceW =
      kind === 'prop_glow'
        ? widthPx * (0.95 - t * 0.58) * (0.85 + 0.15 * Math.cos(globalSec * 3.2 + k))
        : widthPx * (0.72 + Math.sin(t * Math.PI) * 0.28) * (1 - t * 0.32);
    const sliceH = Math.max(2.2, (maxRefH / slices) * (kind === 'prop_glow' ? 0.55 : 0.72));
    const alpha = clamp(intensity * (1 - t * 0.78) * (kind === 'prop_glow' ? 0.92 : 0.65), 0.02, 0.34);

    ctx.fillStyle = `rgba(${rgbStr}, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(x + waveShift, sy, Math.max(3, sliceW * 0.5), sliceH * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Lightweight 60 FPS flipped water/glossy-floor reflection + animated horizontal shimmer ripple strips.
 * Strictly capped at `globalAlpha <= 0.18`, zero `ctx.filter`, zero `shadowBlur`, zero gradient allocations.
 */
export function drawSceneEntityWaterReflection(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    surfaceY: number;
    bandTopY: number;
    bandBottomY: number;
    entityWidthPx: number;
    entityHeightPx: number;
    tintColor: string;
    shimmerColor?: string;
    globalSec: number;
    waveSpeed?: number;
    maxAlpha?: number;
    seed?: number;
    spriteImage?: CanvasImageSource | null;
    spriteNaturalW?: number;
    spriteNaturalH?: number;
  },
): void {
  const {
    x,
    surfaceY,
    bandTopY,
    bandBottomY,
    entityWidthPx,
    entityHeightPx,
    tintColor,
    shimmerColor,
    globalSec,
    waveSpeed = 2.4,
    maxAlpha = 0.16,
    seed = 0,
    spriteImage,
    spriteNaturalW = 0,
    spriteNaturalH = 0,
  } = opts;

  const bandH = bandBottomY - bandTopY;
  if (bandH <= 8 || entityWidthPx <= 6 || entityHeightPx <= 10) return;

  const cappedAlpha = clamp(maxAlpha, 0.02, 0.18);
  const startY = Math.max(bandTopY + 1, Math.min(bandBottomY - 6, surfaceY));
  const refH = Math.min(entityHeightPx * 0.54, bandBottomY - startY - 2);
  if (refH <= 6) return;

  const rgb = parseFxColorRgb(tintColor) || [186, 212, 238];
  const shimmerRgb = parseFxColorRgb(shimmerColor || tintColor) || [224, 242, 254];
  const rgbStr = `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`;
  const shimStr = `${shimmerRgb[0]}, ${shimmerRgb[1]}, ${shimmerRgb[2]}`;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x - entityWidthPx * 1.4, bandTopY, entityWidthPx * 2.8, bandH);
  ctx.clip();

  const sliceCount = 5;
  const hasSprite = Boolean(spriteImage && spriteNaturalW > 0 && spriteNaturalH > 0);
  if (hasSprite && spriteImage) {
    const srcSliceH = spriteNaturalH / sliceCount;
    const dstSliceH = refH / sliceCount;
    for (let k = 0; k < sliceCount; k++) {
      const t = k / sliceCount;
      const sy = startY + t * refH;
      const waveShiftX = Math.sin(globalSec * waveSpeed * 1.65 + k * 1.2 + seed * 0.9) * (1.8 + t * 4.4);
      const srcY = spriteNaturalH - (k + 1) * srcSliceH;
      ctx.save();
      ctx.globalAlpha = clamp(cappedAlpha * (1 - t * 0.72), 0.02, 0.18);
      ctx.translate(x + waveShiftX, sy + dstSliceH);
      ctx.scale(1, -1);
      ctx.drawImage(
        spriteImage,
        0,
        Math.max(0, srcY),
        spriteNaturalW,
        Math.max(1, srcSliceH),
        -entityWidthPx * 0.5,
        0,
        entityWidthPx,
        dstSliceH + 0.5,
      );
      ctx.restore();
    }
  } else {
    // 5 wave-sheared mirrored silhouette ribbons (head tapers cleanly at bottom, torso/skirt widens mid-band)
    for (let k = 0; k < sliceCount; k++) {
      const t = (k + 0.5) / sliceCount;
      const sy = startY + t * refH;
      const waveShiftX = Math.sin(globalSec * waveSpeed * 1.65 + t * 7.8 + seed * 0.9) * (1.8 + t * 4.5);
      const profileW = entityWidthPx * (0.64 + Math.sin(t * Math.PI * 0.88) * 0.34) * (1 - t * 0.25);
      const sliceH = Math.max(2.4, (refH / sliceCount) * 0.78);
      const a = clamp(cappedAlpha * (1 - t * 0.76), 0.02, 0.18);
      ctx.fillStyle = `rgba(${rgbStr}, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(x + waveShiftX, sy, Math.max(3, profileW * 0.5), sliceH * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Crisp horizontal ripple shimmer strips near contact line (zero gradients)
  ctx.lineCap = 'round';
  for (let r = 0; r < 3; r++) {
    const ry = startY + 2 + r * Math.min(8, refH * 0.16);
    const drift = Math.sin(globalSec * waveSpeed * 1.2 + r * 2.1 + seed) * Math.max(4, entityWidthPx * 0.12);
    const halfSpan = Math.max(8, entityWidthPx * (0.48 - r * 0.11));
    const ra = clamp((0.16 - r * 0.04) * (0.75 + 0.25 * Math.cos(globalSec * waveSpeed + r)), 0.03, 0.18);
    ctx.strokeStyle = `rgba(${shimStr}, ${ra.toFixed(3)})`;
    ctx.lineWidth = Math.max(1.0, 2.0 - r * 0.35);
    ctx.beginPath();
    ctx.moveTo(x + drift - halfSpan, ry);
    ctx.lineTo(x + drift + halfSpan, ry);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Gentle optical studio lens vignette and subtle filmic contrast framing
 * applied cleanly over the 2.5D stage (skipped or ultra-light on white blank_canvas).
 */
export function drawStudioOpticalVignette(
  ctx: CanvasRenderingContext2D,
  opts: {
    width: number;
    height: number;
    isDaylight: boolean;
    isLightBlankCanvas: boolean;
  },
): void {
  const { width, height, isDaylight, isLightBlankCanvas } = opts;
  const rw = Math.max(1, Math.round(width));
  const rh = Math.max(1, Math.round(height));
  // Soften dark outer edge & shift center slightly upward so bottom captions & brand pills stay crisp
  const outerAlpha = isLightBlankCanvas ? 0.06 : isDaylight ? 0.21 : 0.34;
  const midAlpha = isLightBlankCanvas ? 0.015 : isDaylight ? 0.06 : 0.09;
  const vig = getOrCacheFxGradient(
    ctx,
    `vig:${rw}x${rh}:${isLightBlankCanvas ? 'L' : isDaylight ? 'D' : 'N'}`,
    () => {
      const g = ctx.createRadialGradient(
        width * 0.5,
        height * 0.43,
        Math.min(width, height) * 0.29,
        width * 0.5,
        height * 0.44,
        Math.max(width, height) * 0.78,
      );
      g.addColorStop(0, 'rgba(0, 0, 0, 0)');
      g.addColorStop(0.70, `rgba(4, 8, 20, ${midAlpha.toFixed(3)})`);
      g.addColorStop(1, `rgba(4, 8, 20, ${outerAlpha.toFixed(3)})`);
      return g;
    },
  );
  ctx.save();
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

/**
 * Primitive 5: Volume-preserving squash-and-stretch & damped spring physics.
 * Returns `{ scaleX, scaleY, offsetY }` where `scaleX * scaleY ≈ 1.0`.
 */
export function evaluateSquashStretchPhysics(
  physics: BlueprintPhysicsConfig | undefined,
  localSec: number,
  globalSec: number,
): { scaleX: number; scaleY: number; offsetY: number } {
  if (!physics) return { scaleX: 1, scaleY: 1, offsetY: 0 };
  const amp = clamp(physics.squashStretch ?? 0.12, 0, 0.45);
  if (amp <= 0.001) return { scaleX: 1, scaleY: 1, offsetY: 0 };
  const damping = clamp(physics.bounceDamping ?? 2.4, 0.5, 8.0);
  const freq = clamp(physics.bounceFreq ?? 2.2, 0.4, 6.0);
  const t = Math.max(0, localSec);
  // Initial landing spring impulse + subtle continuous rhythmic bounce
  const impulse = Math.exp(-damping * t) * Math.cos(t * Math.PI * 2 * freq);
  const steadyWave = Math.sin(globalSec * Math.PI * freq) * 0.22;
  const delta = clamp((impulse * 0.85 + steadyWave) * amp, -0.38, 0.38);
  const scaleY = clamp(1 + delta, 0.65, 1.42);
  const scaleX = clamp(1 / scaleY, 0.7, 1.45);
  const offsetY = Math.min(0, -Math.max(0, delta) * 14);
  return { scaleX, scaleY, offsetY };
}

/**
 * Joint-safe root squash-and-stretch resolver:
 * - Honors explicit `physics` when present.
 * - Otherwise applies a subtle volume-preserving damped micro-spring overshoot on action/shot entry (`localSec < 0.72`)
 *   so every character feels responsive and fluid without breaking connected limb rigs.
 */
export function evaluateAutoTransitionSquashStretch(params: {
  physics?: BlueprintPhysicsConfig;
  localSec: number;
  globalSec: number;
  isJumping?: boolean;
  isSeated?: boolean;
}): { scaleX: number; scaleY: number; offsetY: number } {
  const { physics, localSec, globalSec, isJumping, isSeated } = params;
  if (physics) {
    return evaluateSquashStretchPhysics(physics, localSec, globalSec);
  }
  if (isJumping || isSeated) {
    return { scaleX: 1, scaleY: 1, offsetY: 0 };
  }
  const t = Math.max(0, localSec);
  if (t > 0.72) {
    return { scaleX: 1, scaleY: 1, offsetY: 0 };
  }
  // Subtle, natural settle bounce (`amp <= 0.038`) that decays smoothly to 1.0 before steady idle
  const delta = clamp(-Math.exp(-5.4 * t) * Math.sin(t * Math.PI * 3.8) * 0.038, -0.045, 0.045);
  const scaleY = 1 + delta;
  const scaleX = 1 / scaleY;
  const offsetY = Math.min(0, -Math.max(0, delta) * 10);
  return { scaleX, scaleY, offsetY };
}

/**
 * Primitive 2: Dynamic Anchor Connector (`kind: "connector"`).
 * Renders straight, curved, jagged (lightning/energy), or pulsing beams between two anchor points.
 */
export function drawDynamicAnchorConnector(
  ctx: CanvasRenderingContext2D,
  opts: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    style?: BlueprintConnectorStyle;
    stroke?: string;
    strokeWidth?: number;
    jitterAmp?: number;
    opacity?: number;
    globalSec: number;
    lineDash?: number[];
    trimProgress?: number;
    arrowHead?: boolean;
    headSize?: number;
  },
): void {
  const {
    x1,
    y1,
    x2,
    y2,
    style = 'curved',
    stroke = '#38BDF8',
    strokeWidth = 3.5,
    jitterAmp = 10,
    opacity = 0.92,
    globalSec,
    lineDash,
    trimProgress,
    arrowHead = false,
    headSize,
  } = opts;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) return;

  const hasTrim = typeof trimProgress === 'number' && Number.isFinite(trimProgress);
  const effTrim = hasTrim ? clamp(trimProgress, 0, 1) : 1;
  if (hasTrim && effTrim <= 0.001) return;

  const nx = -dy / dist;
  const ny = dx / dist;

  ctx.save();
  ctx.globalAlpha *= clamp(opacity, 0, 1);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const wave = Math.sin(globalSec * 3.1) * Math.min(28, dist * 0.08);
  const bend = Math.min(72, dist * 0.22) + wave;
  const curveCx = (x1 + x2) * 0.5 + nx * bend;
  const curveCy = (y1 + y2) * 0.5 + ny * bend;

  const sampleConnectorPoints = (jitterSeedOffset: number): Array<{ x: number; y: number }> => {
    const pts: Array<{ x: number; y: number }> = [{ x: x1, y: y1 }];
    if (style === 'straight') {
      pts.push({ x: x2, y: y2 });
    } else if (style === 'curved') {
      const curveSteps = 20;
      for (let i = 1; i <= curveSteps; i++) {
        const u = i / curveSteps;
        const inv = 1 - u;
        pts.push({
          x: inv * inv * x1 + 2 * inv * u * curveCx + u * u * x2,
          y: inv * inv * y1 + 2 * inv * u * curveCy + u * u * y2,
        });
      }
    } else {
      const steps = Math.max(6, Math.min(18, Math.round(dist / 26)));
      const amp = clamp(jitterAmp, 2, 42);
      const timeStep = Math.floor(globalSec * (style === 'jagged' ? 18 : 10));
      for (let i = 1; i < steps; i++) {
        const u = i / steps;
        const env = Math.sin(u * Math.PI);
        const px = x1 + dx * u;
        const py = y1 + dy * u;
        const waveOff =
          style === 'jagged'
            ? (detHash(i * 19.3 + timeStep * 7.1 + jitterSeedOffset) - 0.5) * 2 * amp * env
            : Math.sin(u * Math.PI * 4 - globalSec * 7.5 + jitterSeedOffset) * amp * env;
        pts.push({ x: px + nx * waveOff, y: py + ny * waveOff });
      }
      pts.push({ x: x2, y: y2 });
    }
    return pts;
  };

  const tracePath = (jitterSeedOffset: number) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    if (style === 'straight') {
      ctx.lineTo(x2, y2);
    } else if (style === 'curved') {
      ctx.quadraticCurveTo(curveCx, curveCy, x2, y2);
    } else {
      const pts = sampleConnectorPoints(jitterSeedOffset);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
    }
  };

  let totalLen = dist;
  let tipState: { x: number; y: number; angleRad: number } | null = null;
  if (hasTrim || arrowHead) {
    const mainPts = sampleConnectorPoints(0);
    const cumDists: number[] = [0];
    let acc = 0;
    for (let i = 1; i < mainPts.length; i++) {
      acc += Math.hypot(mainPts[i].x - mainPts[i - 1].x, mainPts[i].y - mainPts[i - 1].y);
      cumDists.push(acc);
    }
    totalLen = Math.max(1, acc);
    const target = totalLen * effTrim;
    for (let i = 1; i < mainPts.length; i++) {
      if (cumDists[i] >= target || i === mainPts.length - 1) {
        const segLen = Math.max(1e-6, cumDists[i] - cumDists[i - 1]);
        const frac = clamp((target - cumDists[i - 1]) / segLen, 0, 1);
        const p0 = mainPts[i - 1];
        const p1 = mainPts[i];
        tipState = {
          x: p0.x + (p1.x - p0.x) * frac,
          y: p0.y + (p1.y - p0.y) * frac,
          angleRad: Math.atan2(p1.y - p0.y, p1.x - p0.x),
        };
        break;
      }
    }
  }

  const shouldTrimDash = hasTrim && effTrim < 0.999;

  if (style === 'energy' || style === 'jagged') {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(4, strokeWidth * 2.4);
    ctx.globalAlpha *= 0.34;
    if (shouldTrimDash) {
      ctx.setLineDash([totalLen * effTrim, totalLen]);
      ctx.lineDashOffset = 0;
    }
    tracePath(0);
    ctx.stroke();
    if (shouldTrimDash) ctx.setLineDash([]);
    ctx.restore();
  }

  ctx.strokeStyle = stroke;
  ctx.lineWidth = Math.max(1.2, strokeWidth);
  if (shouldTrimDash) {
    ctx.setLineDash([totalLen * effTrim, totalLen]);
    ctx.lineDashOffset = 0;
  } else if (Array.isArray(lineDash) && lineDash.length > 0) {
    ctx.setLineDash(lineDash);
    ctx.lineDashOffset = -globalSec * 48;
  } else if (style === 'energy') {
    ctx.setLineDash([12, 6]);
    ctx.lineDashOffset = -globalSec * 85;
  }
  tracePath(0);
  ctx.stroke();
  if (shouldTrimDash) ctx.setLineDash([]);

  if (style === 'energy' || style === 'jagged') {
    if (shouldTrimDash) {
      ctx.setLineDash([totalLen * effTrim, totalLen]);
      ctx.lineDashOffset = 0;
    } else {
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1, strokeWidth * 0.42);
    ctx.globalAlpha *= 0.85;
    tracePath(3.7);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (arrowHead && effTrim > 0.05 && tipState) {
    const hs = Math.max(6, headSize ?? strokeWidth * 3.2);
    ctx.setLineDash([]);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(1.2, strokeWidth);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(tipState.x - Math.cos(tipState.angleRad - 0.5) * hs, tipState.y - Math.sin(tipState.angleRad - 0.5) * hs);
    ctx.lineTo(tipState.x, tipState.y);
    ctx.lineTo(tipState.x - Math.cos(tipState.angleRad + 0.5) * hs, tipState.y - Math.sin(tipState.angleRad + 0.5) * hs);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

/**
 * Normalizes a `BlueprintParticleEmitterSpec` into pixel coordinates and canonical layer:
 * - Coordinates (`x`, `y`, `width`, `height`) `<= 2.0` are treated as `0..1+` viewport fractions
 *   (e.g., `width: 1.2` -> `120%` of viewport width, NEVER `1.2px`!).
 * - Values `> 2.0` and `<= 200` are treated as `0..100%` viewport percentages (`80` -> `80%`).
 * - Values `> 200` fall back to explicit pixel extents for legacy blueprints.
 * - Normalizes `layer: "in_front"` / `"front"` / `"above_characters"` -> `"foreground"`.
 */
export function normalizeParticleEmitterSpec(
  em: BlueprintParticleEmitterSpec,
  width: number,
  height: number,
): {
  ox: number;
  oy: number;
  spanW: number;
  spanH: number;
  layer: 'behind_characters' | 'foreground';
  baseSize: number;
} {
  const resolveAxis = (raw: number | undefined, dim: number, fallbackFrac: number, isSpan = false): number => {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      return dim * fallbackFrac;
    }
    if (isSpan && raw <= 0) return dim * fallbackFrac;
    if (Math.abs(raw) <= 2.0) {
      return raw * dim;
    }
    if (Math.abs(raw) <= 200) {
      return (raw / 100) * dim;
    }
    return raw;
  };

  const rawLayer = typeof em.layer === 'string' ? em.layer.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  const layer: 'behind_characters' | 'foreground' =
    rawLayer === 'behind_characters' || rawLayer === 'behind' || rawLayer === 'background' || rawLayer === 'back'
      ? 'behind_characters'
      : 'foreground';

  const ox = resolveAxis(em.x, width, 0.5, false);
  const oy = resolveAxis(em.y, height, 0.35, false);
  const spanW = Math.max(width * 0.08, resolveAxis(em.width, width, 0.45, true));
  const spanH = Math.max(height * 0.04, resolveAxis(em.height, height, 0.16, true));

  const scaleUnit = Math.max(0.95, Math.min(2.0, Math.min(width, height) / 720));
  const rawSize = typeof em.size === 'number' && Number.isFinite(em.size) ? em.size : Math.min(width, height) * 0.0115;
  // Boost readability slightly on 1080p/1920p canvases so tiny `size: 3..4` embers/sparks remain crisp & visible
  const scaledSize = rawSize <= 8 ? rawSize * Math.max(1.25, scaleUnit) : rawSize * Math.max(1.0, scaleUnit * 0.85);
  const baseSize = clamp(scaledSize, 3.2, 48);

  return { ox, oy, spanW, spanH, layer, baseSize };
}

/**
 * Primitive 3: Deterministic, seek-exact Custom Shape Particle Emitter (`particleEmitters[]`).
 * Zero mutable arrays — every frame at any `globalSec` is mathematically reproducible.
 */
export function drawBlueprintParticleEmitters(
  ctx: CanvasRenderingContext2D,
  opts: {
    width: number;
    height: number;
    emitters?: BlueprintParticleEmitterSpec[];
    targetLayer: 'behind_characters' | 'foreground';
    globalSec: number;
    accent: string;
    opacityMultiplier?: number;
    topHeaderClearY?: number;
    glowIntensity?: number;
    maxGlowAlpha?: number;
    preserveFlameCores?: boolean;
  },
): void {
  const {
    width,
    height,
    emitters,
    targetLayer,
    globalSec,
    accent,
    opacityMultiplier = 1,
    topHeaderClearY = 0,
    glowIntensity = 1.0,
    maxGlowAlpha,
    preserveFlameCores = false,
  } = opts;
  if (!emitters || emitters.length === 0 || opacityMultiplier <= 0.01) return;
  const emitterGlowMul = clamp(Number.isFinite(glowIntensity) ? glowIntensity : 1.0, 0.25, 1.5);
  const explicitGlowAlphaCap =
    typeof maxGlowAlpha === 'number' && Number.isFinite(maxGlowAlpha)
      ? clamp(maxGlowAlpha, 0.05, 1)
      : undefined;

  const safeTopY = Math.max(0, Math.min(height * 0.28, topHeaderClearY));
  const captionBandTopY = height * 0.72;
  const headerAlphaAtten = (py: number): number => {
    let mul = 1;
    if (safeTopY > 8 && py < safeTopY + 14) {
      if (py <= safeTopY * 0.72) mul = 0.14;
      else mul = 0.14 + 0.86 * clamp((py - safeTopY * 0.72) / Math.max(12, safeTopY * 0.28 + 14), 0, 1);
    }
    // Fade particle alpha smoothly across bottom caption band so luminous clouds never wash out captions
    if (py >= captionBandTopY) {
      const capT = clamp((py - captionBandTopY) / Math.max(20, height * 0.18), 0, 1);
      mul *= 1 - capT * 0.84;
    }
    return mul;
  };

  // Pre-count total active particles on this target layer so stress ceilings (e.g. 16 emitters x 200 particles)
  // attenuate additive/alpha accumulation rather than blowing out into white-yellow blobs!
  let totalLayerParticles = 0;
  for (let eIdx = 0; eIdx < emitters.length; eIdx++) {
    const em = emitters[eIdx];
    const norm = normalizeParticleEmitterSpec(em, width, height);
    if (norm.layer !== targetLayer) continue;
    totalLayerParticles += Math.max(1, Math.min(200, Math.round(em.count ?? em.rate ?? 18)));
  }
  const densityAlphaScale =
    totalLayerParticles > 80 ? clamp(Math.pow(64 / totalLayerParticles, 0.56), 0.16, 1) : 1;
  const baseParticleAlphaCap =
    totalLayerParticles > 600 ? 0.24 : totalLayerParticles > 200 ? 0.42 : 0.96;
  const maxParticleAlphaCap =
    explicitGlowAlphaCap !== undefined
      ? Math.min(baseParticleAlphaCap, explicitGlowAlphaCap)
      : baseParticleAlphaCap;
  const maxLayerParticlesBudget = 900;
  const budgetScale =
    totalLayerParticles > maxLayerParticlesBudget
      ? maxLayerParticlesBudget / totalLayerParticles
      : 1;

  for (let eIdx = 0; eIdx < emitters.length; eIdx++) {
    const em = emitters[eIdx];
    const norm = normalizeParticleEmitterSpec(em, width, height);
    if (norm.layer !== targetLayer) continue;
    if (hasExtendedParticleEmitterAddon(em)) {
      if (
        drawExtendedParticleEmitter(ctx, {
          emitter: em,
          emitterIndex: eIdx,
          width,
          height,
          globalSec,
          accent,
          opacityMultiplier,
          headerAlphaAtten,
        })
      ) continue;
    }

    const rawCount = Math.max(1, Math.min(200, Math.round(em.count ?? em.rate ?? 18)));
    const count =
      budgetScale < 1
        ? Math.max(4, Math.round(rawCount * budgetScale))
        : rawCount;
    const indexStride = count > 0 ? rawCount / count : 1;
    const { ox, oy, spanW, spanH, baseSize } = norm;
    const lifeSec = clamp(em.lifeSec ?? 3.6, 0.6, 12);
    const vxBase = (em.vx ?? 0) * width * 0.18;
    const vyBase = (em.vy ?? 0.45) * height * 0.18;
    const wind = (em.wind ?? 0.08) * width * 0.12;
    const gravity = (em.gravity ?? 0.25) * height * 0.14;
    const spinRadPerSec = ((em.spinDegPerSec ?? 90) * Math.PI) / 180;
    const baseAlpha =
      clamp(Math.max(em.opacity ?? 0.86, 0.28), 0.05, 1) * opacityMultiplier * densityAlphaScale;
    const shapeKind = em.shape || (em.customShape?.kind as BlueprintParticleEmitterSpec['shape']) || 'circle';
    const primaryColor =
      em.color ||
      (typeof em.customShape?.fill === 'string' ? em.customShape.fill : undefined) ||
      accent ||
      '#FDE68A';
    const altColor = em.secondaryColor || '#FFFFFF';
    const emIdMeta = String(em.customShape?.id || em.customShape?.partRole || '').trim();
    const isMatteSmokeParticle =
      /(?:smoke|soot|ash)/i.test(emIdMeta) &&
      String(em.customShape?.blendMode || '').trim().toLowerCase() !== 'lighter';
    const isLuminousShape =
      !isMatteSmokeParticle &&
      (shapeKind === 'spark' ||
        shapeKind === 'star' ||
        shapeKind === 'ember' ||
        shapeKind === 'circle' ||
        shapeKind === 'bubble');

    ctx.save();
    if (isLuminousShape) {
      // Never stack `'lighter'` across hundreds of particles or when preserveFlameCores/maxGlowAlpha clamps glow
      const allowLighter =
        !preserveFlameCores &&
        explicitGlowAlphaCap === undefined &&
        emitterGlowMul > 0.9 &&
        (shapeKind === 'spark' || shapeKind === 'ember') &&
        totalLayerParticles <= 140;
      ctx.globalCompositeOperation =
        totalLayerParticles > 260
          ? 'source-over'
          : allowLighter
            ? 'lighter'
            : 'screen';
    }
    for (let drawIdx = 0; drawIdx < count; drawIdx++) {
      const i = indexStride > 1 ? Math.round(drawIdx * indexStride) : drawIdx;
      const seed = eIdx * 997 + i * 31.7 + 13;
      const phaseOffset = detHash(seed + 1.1) * lifeSec;
      const age = ((globalSec + phaseOffset) % lifeSec + lifeSec) % lifeSec;
      const u = age / lifeSec;

      const sx = ox + (detHash(seed + 2.3) - 0.5) * spanW;
      const sy = oy + (detHash(seed + 3.7) - 0.5) * spanH;
      const vx = vxBase * (0.6 + detHash(seed + 4.9) * 0.8) + (detHash(seed + 5.1) - 0.5) * Math.max(36, width * 0.045);
      const vy = vyBase * (0.65 + detHash(seed + 6.3) * 0.7);

      const px = sx + vx * age + 0.5 * wind * age * age + Math.sin(age * 2.8 + seed) * 14;
      const py = sy + vy * age + 0.5 * gravity * age * age;
      if (px < -60 || px > width + 60 || py < -60 || py > height + 60) continue;

      const envAlpha = Math.sin(u * Math.PI);
      const alpha = Math.min(maxParticleAlphaCap, baseAlpha * envAlpha * headerAlphaAtten(py));
      if (alpha <= 0.015) continue;

      const sz = baseSize * (0.72 + detHash(seed + 7.7) * 0.68) * (0.85 + 0.25 * envAlpha);
      const rot = detHash(seed + 8.9) * Math.PI * 2 + spinRadPerSec * age;
      const color = i % 3 === 0 ? altColor : primaryColor;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.globalAlpha = Math.min(maxParticleAlphaCap, alpha);
      ctx.fillStyle = color;
      ctx.strokeStyle = color;

      if (shapeKind === 'leaf' || shapeKind === 'petal') {
        ctx.beginPath();
        ctx.moveTo(0, -sz);
        ctx.quadraticCurveTo(sz * 0.9, -sz * 0.2, 0, sz);
        ctx.quadraticCurveTo(-sz * 0.9, -sz * 0.2, 0, -sz);
        ctx.closePath();
        ctx.fill();
      } else if (shapeKind === 'flower') {
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.ellipse(
            Math.cos(a) * sz * 0.58,
            Math.sin(a) * sz * 0.58,
            sz * 0.52,
            sz * 0.32,
            a,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(0, 0, sz * 0.28, 0, Math.PI * 2);
        ctx.fill();
      } else if (shapeKind === 'confetti') {
        const flip = Math.max(0.25, Math.abs(Math.cos(age * 5.2 + seed)));
        ctx.fillRect(-sz * 0.85, -sz * 0.42 * flip, sz * 1.7, sz * 0.84 * flip);
      } else if (shapeKind === 'ember') {
        const safeEmberColor = sanitizeUniversalBlueprintColor(color, false) || '#F97316';
        const prevAlpha = ctx.globalAlpha;
        ctx.fillStyle = safeEmberColor;
        ctx.globalAlpha = prevAlpha * 0.34 * emitterGlowMul;
        ctx.beginPath();
        ctx.arc(0, 0, sz * 2.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = prevAlpha * 0.76;
        ctx.beginPath();
        ctx.arc(0, 0, sz * 1.05, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = preserveFlameCores ? prevAlpha * 0.78 : prevAlpha;
        ctx.fillStyle = preserveFlameCores ? '#FEF08A' : '#FFFBEB';
        ctx.beginPath();
        ctx.arc(0, 0, sz * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (shapeKind === 'snowflake') {
        ctx.lineWidth = Math.max(1.2, sz * 0.15);
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let s = 0; s < 3; s++) {
          const a = (s * Math.PI) / 3;
          ctx.moveTo(-Math.cos(a) * sz, -Math.sin(a) * sz);
          ctx.lineTo(Math.cos(a) * sz, Math.sin(a) * sz);
        }
        ctx.stroke();
      } else if (shapeKind === 'heart') {
        const hs = sz * 0.82;
        ctx.beginPath();
        ctx.moveTo(0, hs * 0.85);
        ctx.bezierCurveTo(-hs * 1.25, hs * 0.1, -hs * 1.1, -hs * 0.95, 0, -hs * 0.25);
        ctx.bezierCurveTo(hs * 1.1, -hs * 0.95, hs * 1.25, hs * 0.1, 0, hs * 0.85);
        ctx.closePath();
        ctx.fill();
      } else if (shapeKind === 'spark' || shapeKind === 'star') {
        const prevAlpha = ctx.globalAlpha;
        ctx.globalAlpha = prevAlpha * 0.32;
        ctx.beginPath();
        ctx.arc(0, 0, sz * 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = prevAlpha;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const r = k % 2 === 0 ? sz * 1.15 : sz * 0.38;
          const a = (k * Math.PI) / 4;
          if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#FFFBEB';
        ctx.beginPath();
        ctx.arc(0, 0, sz * 0.32, 0, Math.PI * 2);
        ctx.fill();
      } else if (shapeKind === 'bubble') {
        ctx.lineWidth = Math.max(1.3, sz * 0.14);
        ctx.beginPath();
        ctx.arc(0, 0, sz, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.52)';
        ctx.beginPath();
        ctx.arc(-sz * 0.32, -sz * 0.32, sz * 0.24, 0, Math.PI * 2);
        ctx.fill();
      } else if (shapeKind === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(0, 0, sz * 1.15, sz * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (shapeKind === 'polygon') {
        if (em.customShape?.points && em.customShape.points.length >= 3) {
          ctx.beginPath();
          em.customShape.points.forEach((pt, idxPt) => {
            const ptx = Array.isArray(pt) ? pt[0] : pt.x;
            const pty = Array.isArray(pt) ? pt[1] : pt.y;
            const lx = (ptx / 50) * sz;
            const ly = (pty / 50) * sz;
            if (idxPt === 0) ctx.moveTo(lx, ly);
            else ctx.lineTo(lx, ly);
          });
          ctx.closePath();
          ctx.fill();
        } else {
          // Crisp 6-sided regular hexagon fallback when no customShape.points are supplied
          const sides = 6;
          ctx.beginPath();
          for (let s = 0; s < sides; s++) {
            const ang = (s / sides) * Math.PI * 2 - Math.PI / 2;
            const px = Math.cos(ang) * sz;
            const py = Math.sin(ang) * sz;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
        }
      } else {
        const prevAlpha = ctx.globalAlpha;
        ctx.globalAlpha = prevAlpha * 0.3;
        ctx.beginPath();
        ctx.arc(0, 0, sz * 1.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = prevAlpha;
        ctx.beginPath();
        ctx.arc(0, 0, sz * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }
}

/**
 * Lightweight 60fps-safe optical Motion-Blur & Depth-of-Field edge-softness post-FX pass.
 * Uses pure vector gradients & directional kinetic streak lines (zero full-frame pixel readbacks).
 */
export function drawCinematicMotionBlurAndDofPostFx(
  ctx: CanvasRenderingContext2D,
  params: {
    width: number;
    height: number;
    camFrame: CinematicCameraFrame;
    globalSec: number;
    accentColor?: string;
    isDaylight?: boolean;
  },
): void {
  const { width, height, camFrame, globalSec, accentColor = '#F8FAFC', isDaylight = false } = params;
  const mb = camFrame.motionBlurStrength || 0;
  const dofStrength = Math.max(camFrame.dofBlurBgPx || 0, camFrame.dofBlurFgPx || 0);
  if (mb <= 0.02 && dofStrength <= 0.45) return;

  ctx.save();
  // 1. Directional optical motion-blur kinetic veil (aligned with camera pan/orbit velocity)
  if (mb > 0.02) {
    const dirX = camFrame.motionBlurDirX || 1;
    const dirY = camFrame.motionBlurDirY || 0;
    const angle = Math.atan2(dirY, dirX);
    const diag = Math.hypot(width, height);
    const streakCount = Math.max(6, Math.min(18, Math.round(7 + mb * 11)));
    ctx.save();
    ctx.translate(width * 0.5, height * 0.5);
    ctx.rotate(angle);
    const strokeAlpha = Math.min(0.14, 0.03 + mb * 0.095);
    ctx.strokeStyle = isDaylight
      ? `rgba(255, 255, 255, ${strokeAlpha.toFixed(3)})`
      : `rgba(226, 232, 240, ${strokeAlpha.toFixed(3)})`;
    ctx.lineCap = 'round';
    for (let i = 0; i < streakCount; i++) {
      const h1 = detHash(i * 19.7 + 3.1);
      const h2 = detHash(i * 41.3 + 7.9);
      const yPos = (h1 - 0.5) * diag * 0.92;
      // Keep center character focal band subtly cleaner than outer edges
      const edgeWeight = Math.min(1, Math.abs(yPos) / (height * 0.34));
      if (edgeWeight < 0.28) continue;
      const len = diag * (0.14 + h2 * 0.22) * (0.55 + mb * 0.75);
      const travelPhase = ((globalSec * (1.8 + h2 * 1.4) + h1) % 1) - 0.5;
      const xStart = travelPhase * diag * 0.85 - len * 0.5;
      ctx.lineWidth = Math.max(1.2, (1.5 + h2 * 2.4) * (0.6 + mb * 0.6));
      ctx.globalAlpha = 0.45 + 0.55 * edgeWeight;
      ctx.beginPath();
      ctx.moveTo(xStart, yPos);
      ctx.lineTo(xStart + len, yPos);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Subtle optical aperture rim softness when Depth-of-Field is active (keeps subject plane crisp!)
  if (dofStrength > 0.45) {
    const rimAlpha = Math.min(0.18, (dofStrength / 6) * 0.14);
    const rad = ctx.createRadialGradient(
      camFrame.pivotX,
      camFrame.pivotY,
      Math.min(width, height) * 0.30,
      camFrame.pivotX,
      camFrame.pivotY,
      Math.max(width, height) * 0.76,
    );
    rad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    rad.addColorStop(0.72, 'rgba(0, 0, 0, 0)');
    rad.addColorStop(
      1,
      isDaylight
        ? `rgba(248, 250, 252, ${(rimAlpha * 0.85).toFixed(3)})`
        : `rgba(15, 23, 42, ${rimAlpha.toFixed(3)})`,
    );
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, width, height);
    void accentColor;
  }
  ctx.restore();
}

/**
 * Computes compact pill dimensions for `kind: "badge"` shapes.
 * When `explicitW` or `explicitH` are omitted in JSON (e.g. a URL pill like
 * `www.panditjionline.online` with `fontSize: 17`), computes pill height tightly from
 * `fontPx * 1.9` (preserving Indic matra clearance when needed) and horizontal padding
 * from `fontPx * 1.1` on each side instead of over-inflating from default shape `w`/`h`.
 */
export function computeCompactBadgeDimensions(params: {
  textWidth: number;
  fontPx: number;
  explicitW?: number;
  explicitH?: number;
  isIndic?: boolean;
  pillMinHeight?: number;
  matraGuardPx?: number;
  maxBadgeW: number;
}): { bw: number; bh: number; padX: number } {
  const {
    textWidth,
    fontPx,
    explicitW,
    explicitH,
    isIndic = false,
    pillMinHeight = 0,
    matraGuardPx = 0,
    maxBadgeW,
  } = params;
  const safeFontPx = Math.max(8, Number.isFinite(fontPx) ? fontPx : 14);
  const padX = safeFontPx * 1.1;
  const tightW = Math.round(Math.max(12, textWidth) + padX * 2);
  const safeMaxW = Math.max(48, Number.isFinite(maxBadgeW) ? maxBadgeW : tightW);
  const bw =
    typeof explicitW === 'number' && Number.isFinite(explicitW) && explicitW > 0
      ? Math.min(safeMaxW, Math.max(Math.abs(explicitW), Math.round(textWidth + safeFontPx * 0.7)))
      : Math.min(safeMaxW, tightW);

  const compactBaseH = Math.round(safeFontPx * 1.9);
  const minBadgeH = isIndic
    ? Math.max(compactBaseH, Math.round(pillMinHeight), Math.round(safeFontPx * 2.04))
    : compactBaseH;
  const bh =
    typeof explicitH === 'number' && Number.isFinite(explicitH) && explicitH > 0
      ? Math.max(Math.round(Math.abs(explicitH) + (isIndic ? matraGuardPx * 2 : 0)), isIndic ? minBadgeH : Math.round(safeFontPx * 1.45))
      : minBadgeH;

  return { bw, bh, padX };
}

// ============================================================================
// Batch 6 — Procedural Volumetric 3D-Look & Seamless Orbit360 Wrap Helpers
// ============================================================================

export interface VolumetricShadingOptions {
  enabled: boolean;
  lightDir: ResolvedLightDirectionVector;
  orbitDeg?: number;
  pitchDeg?: number;
  rimColor?: string;
  rimIntensity?: number;
  isDaylight?: boolean;
  entityFlipX?: number;
  /** Optional glow multiplier propagated for additive flame/spark guards */
  glowIntensity?: number;
  /** Optional hard cap (0..1) on per-primitive ambient/spark/flame glow alpha */
  maxGlowAlpha?: number;
  /** Opt-in: preserves red -> orange -> yellow flame core separation */
  preserveFlameCores?: boolean;
  /** Opt-in: keeps wave crests, strokes, and dark shadows crisp */
  crispEdges?: boolean;
}

/**
 * Generates a 3-stop procedural volumetric gradient (`highlight -> midtone -> shadow`)
 * oriented along `lightDir` (`lightDirectionDeg`) without external image textures or 3D meshes.
 */
export function createVolumetricDirectionalFill(
  ctx: CanvasRenderingContext2D,
  opts: {
    baseColor: string;
    x: number;
    y: number;
    w: number;
    h: number;
    lightDir: ResolvedLightDirectionVector;
    isSpherical?: boolean;
    entityFlipX?: number;
    highlightFactor?: number;
    shadowFactor?: number;
  },
): string | CanvasGradient {
  const {
    baseColor,
    x,
    y,
    w,
    h,
    lightDir,
    isSpherical = false,
    entityFlipX = 1,
    highlightFactor = 0.28,
    shadowFactor = -0.24,
  } = opts;
  const safeW = Math.max(2, Math.abs(w));
  const safeH = Math.max(2, Math.abs(h));
  const flipSign = entityFlipX < 0 ? -1 : 1;
  const fx = lightDir.lx * flipSign;
  const fy = lightDir.ly;

  const palette = deriveVolumetricThreeStopPalette(baseColor, '#64748B');
  const highlight =
    highlightFactor !== 0.28
      ? shadeHexColor(palette.midtone, highlightFactor, palette.highlight)
      : palette.highlight;
  const shadow =
    shadowFactor !== -0.24
      ? shadeHexColor(palette.midtone, shadowFactor, palette.shadow)
      : palette.shadow;

  const cx = x + safeW * 0.5;
  const cy = y + safeH * 0.5;
  const rx = safeW * 0.5;
  const ry = safeH * 0.5;

  try {
    const grad = isSpherical
      ? ctx.createRadialGradient(
          cx + fx * rx * 0.42,
          cy + fy * ry * 0.42,
          Math.max(1, Math.min(rx, ry) * 0.08),
          cx,
          cy,
          Math.max(2, Math.max(rx, ry) * 1.08),
        )
      : ctx.createLinearGradient(
          cx + fx * rx,
          cy + fy * ry,
          cx - fx * rx,
          cy - fy * ry,
        );
    grad.addColorStop(0, highlight);
    grad.addColorStop(0.5, palette.midtone);
    grad.addColorStop(1, shadow);
    return grad;
  } catch {
    return baseColor;
  }
}

/**
 * Draws a crisp directional rim-light edge highlight facing `lightDir` (`lightDirectionDeg`)
 * in `volumetric_25d` mode for sharp 3D silhouette separation.
 */
export function drawCrispDirectionalRimEdge(
  ctx: CanvasRenderingContext2D,
  opts: {
    cx: number;
    cy: number;
    radiusX: number;
    radiusY: number;
    rimColor?: string;
    intensity?: number;
    lightDir: ResolvedLightDirectionVector;
    entityFlipX?: number;
    shape?: 'ellipse' | 'rect';
  },
): void {
  const {
    cx,
    cy,
    radiusX,
    radiusY,
    rimColor = '#FFFBEB',
    intensity = 0.72,
    lightDir,
    entityFlipX = 1,
    shape = 'ellipse',
  } = opts;
  const rx = Math.max(2, Math.abs(radiusX));
  const ry = Math.max(2, Math.abs(radiusY));
  if (rx < 4 || ry < 4 || intensity <= 0.02) return;

  const flipSign = entityFlipX < 0 ? -1 : 1;
  const fx = lightDir.lx * flipSign;
  const fy = lightDir.ly;
  const safeRim = normalizeSixDigitHexAndOpacity(rimColor, '#FFFBEB', 0.28);
  const alpha = clamp(safeRim.opacity * clamp(intensity, 0.2, 1.25) * 1.15, 0.12, 0.38);

  ctx.save();
  // Clip strictly inside entity silhouette so highlights can never float in empty air (zero stroked arcs!)
  ctx.beginPath();
  if (shape === 'rect') {
    ctx.rect(cx - rx, cy - ry, rx * 2, ry * 2);
  } else {
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  }
  ctx.clip();

  ctx.globalCompositeOperation = 'screen';
  const rimGrad = ctx.createLinearGradient(
    cx + fx * rx * 1.05,
    cy + fy * ry * 0.85,
    cx + fx * rx * 0.15,
    cy - fy * ry * 0.25,
  );
  rimGrad.addColorStop(0, sixDigitHexToRgba(safeRim.hex, alpha));
  rimGrad.addColorStop(0.42, sixDigitHexToRgba(safeRim.hex, alpha * 0.44));
  rimGrad.addColorStop(1, sixDigitHexToRgba(safeRim.hex, 0));
  ctx.fillStyle = rimGrad;
  ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
  ctx.restore();
}

/**
 * Draws grounded elliptical contact shadows individually beneath each character foot
 * (or quadruped paw/hoof), softly shrinking/fading when a stride lifts off `footY`.
 */
export function drawPerFootContactShadows(
  ctx: CanvasRenderingContext2D,
  opts: {
    feet: Array<{
      x: number;
      footY: number;
      radiusX: number;
      radiusY: number;
      liftRatio?: number;
    }>;
    opacityMultiplier?: number;
    isDaylight?: boolean;
    lightDir?: ResolvedLightDirectionVector;
  },
): void {
  const { feet, opacityMultiplier = 1, isDaylight = true, lightDir } = opts;
  if (!Array.isArray(feet) || feet.length === 0) return;
  for (const foot of feet) {
    if (!Number.isFinite(foot.x) || !Number.isFinite(foot.footY)) continue;
    drawStudioGroundContactShadow(ctx, {
      x: foot.x,
      footY: foot.footY,
      radiusX: Math.max(4, foot.radiusX),
      radiusY: Math.max(1.8, foot.radiusY),
      opacityMultiplier,
      altitudeRatio: clamp(foot.liftRatio ?? 0, 0, 1),
      isDaylight,
      lightDir,
    });
  }
}

/**
 * Draws a grounded elliptical contact shadow directly beneath an individual vehicle tire/wheel.
 */
export function drawWheelContactShadow(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    wheelBottomY: number;
    wheelRadiusX: number;
    opacityMultiplier?: number;
    isDaylight?: boolean;
    lightDir?: ResolvedLightDirectionVector;
  },
): void {
  const {
    x,
    wheelBottomY,
    wheelRadiusX,
    opacityMultiplier = 1,
    isDaylight = true,
    lightDir,
  } = opts;
  const r = Math.max(4, wheelRadiusX);
  drawStudioGroundContactShadow(ctx, {
    x,
    footY: wheelBottomY,
    radiusX: r * 1.28,
    radiusY: Math.max(2.2, r * 0.28),
    opacityMultiplier,
    altitudeRatio: 0,
    isDaylight,
    lightDir,
  });
}

/**
 * Computes pseudo-3D extrusion offset `(dx, dy)` in pixels driven by `orbitDeg` and `pitchDeg`.
 */
export function resolvePseudo3dExtrusionOffset(
  orbitDeg: number | undefined,
  pitchDeg: number | undefined,
  widthPx: number,
  heightPx: number,
  depthScale = 1,
): { dx: number; dy: number } {
  const minDim = Math.max(6, Math.min(Math.abs(widthPx), Math.abs(heightPx)));
  const safeScale = clamp(depthScale, 0.2, 2.2);
  const baseSide = clamp(minDim * 0.14, 4, 20) * safeScale;
  const baseTop = clamp(minDim * 0.11, 3, 16) * safeScale;
  const orbitRad = ((Number.isFinite(orbitDeg) ? (orbitDeg as number) : 0) * Math.PI) / 180;
  // Bias slightly +0.42 when orbitDeg is 0 so three-quarter side depth shows immediately,
  // shifting cleanly across left/right sides as orbit360 rotates.
  const rawSideFactor = -Math.sin(orbitRad) * 1.35 + 0.42;
  const dx = clamp(rawSideFactor * baseSide, -28 * safeScale, 28 * safeScale);

  const pitchVal = Number.isFinite(pitchDeg) ? (pitchDeg as number) : 14;
  const pitchRad = (clamp(pitchVal, -45, 60) * Math.PI) / 180;
  // Negative dy places the beveled top cap above the front face; low-angle hero reverses to underside.
  const rawTopFactor = -(Math.sin(pitchRad) * 1.25 + 0.32);
  const dy = clamp(rawTopFactor * baseTop, -22 * safeScale, 22 * safeScale);

  return {
    dx: Number(dx.toFixed(2)),
    dy: Number(dy.toFixed(2)),
  };
}

/**
 * Draws 12–18% darker pseudo-3D side and top extrusion polygons BEHIND a geometric prop face
 * so boxes, altars, thrones, buildings, and vehicles show physical volume during orbit360 / pitchDeg moves.
 */
export function drawPseudo3dExtrusionPolygon(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    baseColor: string;
    orbitDeg?: number;
    pitchDeg?: number;
    depthScale?: number;
    strokeColor?: string;
    strokeWidth?: number;
    points?: Array<{ x: number; y: number }>;
  },
): void {
  const {
    x,
    y,
    w,
    h,
    baseColor,
    orbitDeg,
    pitchDeg,
    depthScale = 1,
    strokeColor,
    strokeWidth = 1,
    points,
  } = opts;
  const safeW = Math.abs(w);
  const safeH = Math.abs(h);
  if (safeW < 6 || safeH < 6) return;

  const { dx, dy } = resolvePseudo3dExtrusionOffset(orbitDeg, pitchDeg, safeW, safeH, depthScale);
  if (Math.hypot(dx, dy) < 1.5) return;

  const palette = deriveVolumetricThreeStopPalette(baseColor, '#475569');
  const sideColor = palette.extrusionSide; // 15% darker
  const capColor = dy <= 0 ? palette.extrusionTop : palette.extrusionBottom; // 12% darker top / 18% darker underside

  ctx.save();
  ctx.lineJoin = 'round';

  if (Array.isArray(points) && points.length >= 3) {
    // Smooth extruded polygonal side-ribbons without harsh wireframe edge strokes
    for (let i = 0; i < points.length; i++) {
      const p1 = points[i];
      const p2 = points[(i + 1) % points.length];
      ctx.fillStyle = Math.abs(p2.y - p1.y) >= Math.abs(p2.x - p1.x) ? sideColor : capColor;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p2.x + dx, p2.y + dy);
      ctx.lineTo(p1.x + dx, p1.y + dy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // Side face (left edge when dx < 0, right edge when dx >= 0)
  const sideEdgeX = dx >= 0 ? x + safeW : x;
  ctx.fillStyle = sideColor;
  ctx.beginPath();
  ctx.moveTo(sideEdgeX, y);
  ctx.lineTo(sideEdgeX + dx, y + dy);
  ctx.lineTo(sideEdgeX + dx, y + safeH + dy);
  ctx.lineTo(sideEdgeX, y + safeH);
  ctx.closePath();
  ctx.fill();
  if (strokeColor) {
    ctx.save();
    ctx.globalAlpha *= 0.3;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = Math.max(0.7, strokeWidth * 0.65);
    ctx.stroke();
    ctx.restore();
  }

  // Top (or underside) bevel plane
  const capEdgeY = dy <= 0 ? y : y + safeH;
  ctx.fillStyle = capColor;
  ctx.beginPath();
  ctx.moveTo(x, capEdgeY);
  ctx.lineTo(x + dx, capEdgeY + dy);
  ctx.lineTo(x + safeW + dx, capEdgeY + dy);
  ctx.lineTo(x + safeW, capEdgeY);
  ctx.closePath();
  ctx.fill();
  if (strokeColor) {
    ctx.save();
    ctx.globalAlpha *= 0.3;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = Math.max(0.7, strokeWidth * 0.65);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Seamless modulo parallax offset wrap inside `[-tileSpanPx, 0]` so multi-tile copies
 * `[wrapped, wrapped + tileSpanPx, wrapped + 2 * tileSpanPx]` cover `[0, width]` with zero blank seams
 * during `orbit360` and horizontal pan camera moves.
 */
export function computeWrappedParallaxOffsetPx(
  offsetPx: number,
  tileSpanPx: number,
): number {
  const span = Math.max(1, Number.isFinite(tileSpanPx) ? tileSpanPx : 1);
  const raw = Number.isFinite(offsetPx) ? offsetPx : 0;
  return (((raw % span) + span) % span) - span;
}

// ============================================================================
// 3-Point 2D Lighting (Mobile-Safe, Hero-Only, Strictly 6-Digit Hex + Opacity)
// ============================================================================

export interface SixDigitColorWithOpacity {
  /** Always strictly 6-digit `#RRGGBB` (never `#RRGGBBAA`). */
  hex: string;
  /** Separate numeric opacity clamped to 0..1. */
  opacity: number;
}

export interface ThreePointLightingSpec {
  keyColor: string;
  keyOpacity: number;
  rimColor: string;
  rimOpacity: number;
  twoToneColor: string;
  twoToneOpacity: number;
  shadowOpacity: number;
  heroOnlyRim: boolean;
  isDaylight: boolean;
  lightDir: ResolvedLightDirectionVector;
}

/**
 * Guarantees a strictly 6-digit `#RRGGBB` hex string + separate numeric opacity (0..1).
 * Converts any incoming `#RRGGBBAA`, `#RGB`, `#RGBA`, or `rgba(...)` cleanly so mobile WebViews
 * and Canvas 2D exporters never see 8-digit hex strings.
 */
export function normalizeSixDigitHexAndOpacity(
  input: unknown,
  fallbackHex: string,
  fallbackOpacity = 1,
): SixDigitColorWithOpacity {
  const safeFallbackOpacity = clamp(
    Number.isFinite(fallbackOpacity) ? fallbackOpacity : 1,
    0,
    1,
  );
  const safeFallbackHex = /^#[0-9a-f]{6}$/i.test(fallbackHex.trim())
    ? fallbackHex.trim().toUpperCase()
    : '#FFF8E7';

  if (typeof input !== 'string' || !input.trim()) {
    return { hex: safeFallbackHex, opacity: safeFallbackOpacity };
  }
  const s = input.trim();

  // #RRGGBBAA -> #RRGGBB + opacity
  const hex8 = /^#([0-9a-f]{6})([0-9a-f]{2})$/i.exec(s);
  if (hex8) {
    const a = parseInt(hex8[2], 16) / 255;
    return {
      hex: `#${hex8[1].toUpperCase()}`,
      opacity: Number(clamp(a * safeFallbackOpacity, 0, 1).toFixed(3)),
    };
  }
  // #RRGGBB
  const hex6 = /^#([0-9a-f]{6})$/i.exec(s);
  if (hex6) {
    return {
      hex: `#${hex6[1].toUpperCase()}`,
      opacity: Number(safeFallbackOpacity.toFixed(3)),
    };
  }
  // #RGBA -> #RRGGBB + opacity
  const hex4 = /^#([0-9a-f])([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s);
  if (hex4) {
    const a = parseInt(hex4[4] + hex4[4], 16) / 255;
    return {
      hex: `#${(hex4[1] + hex4[1] + hex4[2] + hex4[2] + hex4[3] + hex4[3]).toUpperCase()}`,
      opacity: Number(clamp(a * safeFallbackOpacity, 0, 1).toFixed(3)),
    };
  }
  // #RGB -> #RRGGBB
  const hex3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s);
  if (hex3) {
    return {
      hex: `#${(hex3[1] + hex3[1] + hex3[2] + hex3[2] + hex3[3] + hex3[3]).toUpperCase()}`,
      opacity: Number(safeFallbackOpacity.toFixed(3)),
    };
  }
  // rgba(r, g, b, a) / rgb(r, g, b)
  const rgbMatch = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(s);
  if (rgbMatch) {
    const toHex2 = (v: number) =>
      Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0').toUpperCase();
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    const a = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
    return {
      hex: `#${toHex2(r)}${toHex2(g)}${toHex2(b)}`,
      opacity: Number(clamp((Number.isFinite(a) ? a : 1) * safeFallbackOpacity, 0, 1).toFixed(3)),
    };
  }

  return { hex: safeFallbackHex, opacity: Number(safeFallbackOpacity.toFixed(3)) };
}

function sixDigitHexToRgba(hex: string, alpha: number): string {
  const clean = normalizeSixDigitHexAndOpacity(hex, '#FFFFFF', alpha);
  const r = parseInt(clean.hex.slice(1, 3), 16);
  const g = parseInt(clean.hex.slice(3, 5), 16);
  const b = parseInt(clean.hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${clean.opacity.toFixed(3)})`;
}

/**
 * Resolves a balanced, strictly 6-digit-hex 3-point 2D lighting profile (`Key + Rim + Clipped 2-Tone + Ground Shadow`).
 * Auto-tunes contrast for daylight vs night/dramatic moods and defaults `heroOnlyRim` to `true` for mobile safety.
 */
export function resolveThreePointLighting(opts: {
  shotLighting?: {
    keyColor?: string;
    keyIntensity?: number;
    rimColor?: string;
    rimIntensity?: number;
    twoToneOpacity?: number;
    heroOnlyRim?: boolean;
  };
  moodRimColor?: string;
  isDaylight?: boolean;
  lightDir: ResolvedLightDirectionVector;
  legacyRimIntensity?: number;
  legacyShadowOpacity?: number;
  renderMode?: '2d' | 'volumetric_25d';
}): ThreePointLightingSpec {
  const {
    shotLighting,
    moodRimColor,
    isDaylight = true,
    lightDir,
    legacyRimIntensity,
    legacyShadowOpacity,
    renderMode = 'volumetric_25d',
  } = opts;
  const isVol = renderMode === 'volumetric_25d';

  const defaultKeyHex = isDaylight ? '#FFF8E1' : '#FFE4B5';
  const defaultRimHex = moodRimColor || (isDaylight ? '#FFFBEB' : '#BAE6FD');
  const defaultTwoToneHex = isDaylight ? '#1E293B' : '#0B1120';

  const defaultKeyOpacity = isVol ? (isDaylight ? 0.20 : 0.24) : 0.08;
  const defaultRimOpacity = isVol ? (isDaylight ? 0.34 : 0.48) : 0.16;
  const defaultTwoToneOpacity = isVol ? (isDaylight ? 0.17 : 0.24) : 0.07;

  const keyNorm = normalizeSixDigitHexAndOpacity(
    shotLighting?.keyColor,
    defaultKeyHex,
    shotLighting?.keyIntensity !== undefined ? clamp(shotLighting.keyIntensity, 0, 1) * 0.5 : defaultKeyOpacity,
  );
  const rimFallbackOpacity =
    shotLighting?.rimIntensity !== undefined
      ? clamp(shotLighting.rimIntensity, 0, 1) * 0.72
      : legacyRimIntensity !== undefined
        ? clamp(legacyRimIntensity, 0, 1.5) * 0.42
        : defaultRimOpacity;
  const rimNorm = normalizeSixDigitHexAndOpacity(
    shotLighting?.rimColor ?? moodRimColor,
    defaultRimHex,
    rimFallbackOpacity,
  );
  const twoToneOpacity = clamp(
    shotLighting?.twoToneOpacity !== undefined ? shotLighting.twoToneOpacity : defaultTwoToneOpacity,
    0,
    0.44,
  );

  return {
    keyColor: keyNorm.hex,
    keyOpacity: Number(clamp(keyNorm.opacity, 0, 0.48).toFixed(3)),
    rimColor: rimNorm.hex,
    rimOpacity: Number(clamp(rimNorm.opacity, 0, 0.72).toFixed(3)),
    twoToneColor: defaultTwoToneHex,
    twoToneOpacity: Number(twoToneOpacity.toFixed(3)),
    shadowOpacity: Number(clamp(legacyShadowOpacity ?? (isDaylight ? 0.72 : 0.90), 0, 1.5).toFixed(3)),
    heroOnlyRim: shotLighting?.heroOnlyRim !== false,
    isDaylight,
    lightDir,
  };
}

/**
 * Mobile FPS/RAM safety cap: picks at most `maxHeroes` (default 2) character indices per frame
 * to receive full 3-point hero rim halo + 2-tone cel shading:
 *   1. Active speaker (`activeSpeakerIndex`)
 *   2. Front-layer / largest-scale hero character
 */
export function selectHeroLightingIndices(
  characters: Array<{ zLayer?: string; scale?: number; isCrowdHero?: boolean }>,
  activeSpeakerIndex: number,
  heroOnlyRim = true,
  maxHeroes = 2,
): Set<number> {
  const result = new Set<number>();
  if (!Array.isArray(characters) || characters.length === 0) return result;
  if (!heroOnlyRim) {
    // Still cap modestly for mobile export safety if a huge crowd is authored
    const cap = Math.min(characters.length, 4);
    for (let i = 0; i < cap; i++) result.add(i);
    return result;
  }
  const safeMax = Math.max(1, Math.min(2, Math.round(maxHeroes)));
  if (activeSpeakerIndex >= 0 && activeSpeakerIndex < characters.length) {
    result.add(activeSpeakerIndex);
  }
  if (result.size < safeMax) {
    const ranked = characters
      .map((c, idx) => ({
        idx,
        score:
          (c?.isCrowdHero ? 100 : 0) +
          (c?.zLayer === 'front' ? 20 : c?.zLayer === 'back' ? -10 : 0) +
          (typeof c?.scale === 'number' && Number.isFinite(c.scale) ? c.scale * 10 : 10),
      }))
      .sort((a, b) => b.score - a.score || a.idx - b.idx);
    for (const item of ranked) {
      if (result.size >= safeMax) break;
      result.add(item.idx);
    }
  }
  return result;
}

/**
 * Subtle 2-tone cel shadow terminator + soft key light wash.
 * MUST be called strictly INSIDE an existing `ctx.clip()` silhouette path (zero detached lines or arcs!).
 */
export function drawClippedTwoToneShade(
  ctx: CanvasRenderingContext2D,
  opts: {
    cx: number;
    cy: number;
    halfW: number;
    halfH: number;
    lighting: ThreePointLightingSpec;
    entityFlipX?: number;
    strengthMul?: number;
  },
): void {
  const { cx, cy, halfW, halfH, lighting, entityFlipX = 1, strengthMul = 1 } = opts;
  const shadowAlpha = clamp(lighting.twoToneOpacity * strengthMul, 0, 0.44);
  const keyAlpha = clamp(lighting.keyOpacity * strengthMul, 0, 0.38);
  if ((shadowAlpha <= 0.01 && keyAlpha <= 0.01) || halfW <= 3 || halfH <= 3) return;

  const flipSign = entityFlipX < 0 ? -1 : 1;
  const lx = lighting.lightDir.lx * flipSign;
  const ly = lighting.lightDir.ly;

  ctx.save();
  // 1) Shadow-side directional 2-tone terminator opposite the key light vector
  if (shadowAlpha > 0.01) {
    const shadGrad = ctx.createLinearGradient(
      cx + lx * halfW * 0.9,
      cy + ly * halfH * 0.9,
      cx - lx * halfW * 0.95,
      cy - ly * halfH * 0.95,
    );
    shadGrad.addColorStop(0, sixDigitHexToRgba(lighting.twoToneColor, 0));
    shadGrad.addColorStop(0.28, sixDigitHexToRgba(lighting.twoToneColor, shadowAlpha * 0.08));
    shadGrad.addColorStop(0.56, sixDigitHexToRgba(lighting.twoToneColor, shadowAlpha * 0.36));
    shadGrad.addColorStop(0.80, sixDigitHexToRgba(lighting.twoToneColor, shadowAlpha * 0.72));
    shadGrad.addColorStop(1, sixDigitHexToRgba(lighting.twoToneColor, shadowAlpha * 0.92));
    ctx.fillStyle = shadGrad;
    ctx.fillRect(cx - halfW * 1.3, cy - halfH * 1.3, halfW * 2.6, halfH * 2.6);
  }

  // 2) Soft warm key-side lift facing the key light vector
  if (keyAlpha > 0.01) {
    const keyGrad = ctx.createRadialGradient(
      cx + lx * halfW * 0.65,
      cy + ly * halfH * 0.58,
      Math.max(2, Math.min(halfW, halfH) * 0.08),
      cx + lx * halfW * 0.2,
      cy + ly * halfH * 0.2,
      Math.max(halfW, halfH) * 1.15,
    );
    keyGrad.addColorStop(0, sixDigitHexToRgba(lighting.keyColor, keyAlpha));
    keyGrad.addColorStop(0.65, sixDigitHexToRgba(lighting.keyColor, keyAlpha * 0.28));
    keyGrad.addColorStop(1, sixDigitHexToRgba(lighting.keyColor, 0));
    ctx.fillStyle = keyGrad;
    ctx.fillRect(cx - halfW * 1.3, cy - halfH * 1.3, halfW * 2.6, halfH * 2.6);
  }

  // 3) Silhouette-locked inner rim highlight strictly INSIDE caller's ctx.clip() (zero detached lines!)
  const rimAlpha = clamp(lighting.rimOpacity * strengthMul * 1.08, 0, 0.54);
  if (rimAlpha > 0.015) {
    const rimGrad = ctx.createLinearGradient(
      cx - lx * halfW * 1.05,
      cy - ly * halfH * 0.75,
      cx - lx * halfW * 0.25,
      cy,
    );
    rimGrad.addColorStop(0, sixDigitHexToRgba(lighting.rimColor, rimAlpha));
    rimGrad.addColorStop(0.36, sixDigitHexToRgba(lighting.rimColor, rimAlpha * 0.52));
    rimGrad.addColorStop(0.68, sixDigitHexToRgba(lighting.rimColor, rimAlpha * 0.18));
    rimGrad.addColorStop(1, sixDigitHexToRgba(lighting.rimColor, 0));
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = rimGrad;
    ctx.fillRect(cx - halfW * 1.3, cy - halfH * 1.3, halfW * 2.6, halfH * 2.6);
  }
  ctx.restore();
}

/**
 * Crisp contour-accurate 2D offset hero rim highlight drawn along the silhouette edge
 * opposite the active key light, backed by a tight feathered bloom (no bloated oval wash).
 * Strictly uses 6-digit `#RRGGBB` + separate numeric opacity (zero `#RRGGBBAA`, zero `ctx.filter`).
 */
export function drawSoftHeroRimHalo(
  ctx: CanvasRenderingContext2D,
  opts: {
    cx: number;
    cy: number;
    radiusX: number;
    radiusY: number;
    lighting: ThreePointLightingSpec;
    entityFlipX?: number;
  },
): void {
  const { cx, cy, radiusX, radiusY, lighting, entityFlipX = 1 } = opts;
  const rimAlpha = clamp(lighting.rimOpacity * 0.85, 0, 0.56);
  if (rimAlpha <= 0.015 || radiusX <= 4 || radiusY <= 4) return;

  const flipSign = entityFlipX < 0 ? -1 : 1;
  // Position rim edge opposite primary key light to separate hero crisply from background
  const rimDirX = -lighting.lightDir.lx * flipSign;
  const rimDirY = Math.min(-0.22, -lighting.lightDir.ly * 0.45 - 0.3);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // 1) Gentle subject-centered radial separation aura (reuses cached unit gradient; zero strokes)
  const auraPeak = Math.round(clamp(rimAlpha * 0.18, 0.02, 0.14) * 50) / 50;
  const auraGrad = getOrCacheFxGradient(ctx, `auraS:${lighting.rimColor}:${auraPeak.toFixed(2)}`, () => {
    const g = ctx.createRadialGradient(0, 0, 0.12, 0, 0, 1);
    g.addColorStop(0, sixDigitHexToRgba(lighting.rimColor, auraPeak));
    g.addColorStop(0.36, sixDigitHexToRgba(lighting.rimColor, auraPeak * 0.56));
    g.addColorStop(0.68, sixDigitHexToRgba(lighting.rimColor, auraPeak * 0.2));
    g.addColorStop(1, sixDigitHexToRgba(lighting.rimColor, 0));
    return g;
  });
  ctx.save();
  ctx.translate(cx, cy - radiusY * 0.06);
  ctx.scale(radiusX * 1.12, radiusY * 1.04);
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2) Soft feathered directional rim ambient bloom ONLY — zero unclipped stroked arcs!
  // Crisp silhouette-edge rim highlights are drawn strictly inside ctx.clip() via drawClippedTwoToneShade.
  const bloomRx = radiusX * 0.88;
  const bloomRy = radiusY * 0.88;
  const bx = cx + rimDirX * radiusX * 0.34;
  const by = cy + rimDirY * radiusY * 0.2;
  const bloomPeak = Math.round(clamp(rimAlpha * 0.28, 0.02, 0.20) * 50) / 50;
  const bloomGrad = getOrCacheFxGradient(ctx, `rimB:${lighting.rimColor}:${bloomPeak.toFixed(2)}`, () => {
    const g = ctx.createRadialGradient(0, 0, 0.14, 0, 0, 1);
    g.addColorStop(0, sixDigitHexToRgba(lighting.rimColor, bloomPeak));
    g.addColorStop(0.36, sixDigitHexToRgba(lighting.rimColor, bloomPeak * 0.54));
    g.addColorStop(0.68, sixDigitHexToRgba(lighting.rimColor, bloomPeak * 0.2));
    g.addColorStop(1, sixDigitHexToRgba(lighting.rimColor, 0));
    return g;
  });
  ctx.translate(bx, by);
  ctx.scale(bloomRx, bloomRy);
  ctx.fillStyle = bloomGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Lightweight 2-tone cel shading overlay for hero props (bike, wallet, car, trophy, etc.)
 * aligned to the active scene key-light direction. Zero `ctx.filter`, zero `shadowBlur`,
 * strictly 6-digit `#RRGGBB` + separate numeric opacity.
 */
export function drawPropTwoToneCelOverlay(
  ctx: CanvasRenderingContext2D,
  opts: {
    cx: number;
    cy: number;
    halfW: number;
    halfH: number;
    lightDir: ResolvedLightDirectionVector;
    keyColor?: string;
    rimColor?: string;
    shadeOpacity?: number;
    highlightOpacity?: number;
  },
): void {
  const {
    cx,
    cy,
    halfW,
    halfH,
    lightDir,
    keyColor = '#FFF7ED',
    rimColor = '#38BDF8',
    shadeOpacity = 0.22,
    highlightOpacity = 0.16,
  } = opts;
  if (halfW <= 4 || halfH <= 4) return;
  const safeKey = normalizeSixDigitHexAndOpacity(keyColor, '#FFF7ED', highlightOpacity);
  const safeRim = normalizeSixDigitHexAndOpacity(rimColor, '#38BDF8', shadeOpacity);
  const keyRight = lightDir.lx >= 0;

  ctx.save();
  // Clip softly inside rounded prop silhouette so shading never spills past prop edges (zero hard lines!)
  ctx.beginPath();
  ctx.ellipse(cx, cy, halfW * 0.88, halfH * 0.84, 0, 0, Math.PI * 2);
  ctx.clip();

  const litSign = keyRight ? 1 : -1;
  // Smooth directional shade band from cool shadow side across toward lit side
  const shadeGrad = ctx.createLinearGradient(
    cx - litSign * halfW * 0.9,
    cy + halfH * 0.35,
    cx + litSign * halfW * 0.5,
    cy - halfH * 0.45,
  );
  shadeGrad.addColorStop(0, sixDigitHexToRgba('#0F172A', clamp(shadeOpacity * 0.9, 0, 0.28)));
  shadeGrad.addColorStop(0.55, sixDigitHexToRgba('#0F172A', 0));
  shadeGrad.addColorStop(1, sixDigitHexToRgba(safeKey.hex, clamp(safeKey.opacity * 0.95, 0, 0.24)));
  ctx.fillStyle = shadeGrad;
  ctx.fillRect(cx - halfW, cy - halfH, halfW * 2, halfH * 2);

  // Soft silhouette-locked opposite rim accent glow (zero straight stroke() line!)
  const rimGrad = ctx.createLinearGradient(
    cx - litSign * halfW * 0.92,
    cy - halfH * 0.25,
    cx - litSign * halfW * 0.32,
    cy + halfH * 0.1,
  );
  rimGrad.addColorStop(0, sixDigitHexToRgba(safeRim.hex, clamp(safeRim.opacity * 0.9, 0, 0.24)));
  rimGrad.addColorStop(1, sixDigitHexToRgba(safeRim.hex, 0));
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = rimGrad;
  ctx.fillRect(cx - halfW, cy - halfH, halfW * 2, halfH * 2);

  ctx.restore();
}
