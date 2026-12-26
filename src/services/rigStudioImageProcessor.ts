/**
 * Rig Studio Image Processor
 *
 * Pure pixel/geometry utilities + browser-guarded HTML5 Canvas encoders for:
 *  - Auto-downscaling large uploads (<= 768px sprites, <= 1280px full scenes)
 *  - Lossy WebP / transparent PNG compression targeting < 400 KB mobile budget
 *  - Zero-API border flood-fill alpha cutout (no ctx.filter, no shadowBlur)
 *  - Multi-subject crop box extraction (multiple characters/props from 1 image)
 *  - Full-scene 2.5D parallax depth band splitting (far: 0.15, mid: 0.55, fg: 0.95)
 */

import type {
  BlueprintAssetLibraryBackground,
  BlueprintCharacterSpec,
  BlueprintCustomShape,
  BlueprintPropSpec,
} from './mp4DirectorService';
import type { CustomAssetVaultItem } from './customAssetVaultService';

export const RIG_STUDIO_MAX_SPRITE_DIM = 768;
export const RIG_STUDIO_MAX_SCENE_DIM = 1280;
export const RIG_STUDIO_TARGET_MAX_BYTES = 400 * 1024; // 400 KB per asset
export const MAX_RIG_SPRITES_PER_PROJECT = 16;

export type RigSubjectCategory = 'character' | 'prop' | 'full_scene';
export type RigFacingDirection = 'front' | 'left' | 'right';

export interface RigCropRegionSpec {
  id: string;
  label: string;
  category: 'character' | 'prop';
  facing?: RigFacingDirection;
  /** Normalized top-left X in [0..1] */
  x: number;
  /** Normalized top-left Y in [0..1] */
  y: number;
  /** Normalized width in [0.05..1] */
  w: number;
  /** Normalized height in [0.05..1] */
  h: number;
  scale?: number;
}

export interface ParallaxBandGeometry {
  role: 'far' | 'mid' | 'fg';
  srcY: number;
  srcH: number;
  yPercent: number;
  hPercent: number;
  parallaxSpeed: number;
  zIndex: number;
}

export interface BuiltRigAssetOutput {
  id: string;
  label: string;
  category: 'characters' | 'props' | 'backgrounds';
  mediaKey: string;
  mediaDataUri: string;
  width: number;
  height: number;
  approxBytes: number;
  characterDef?: Partial<BlueprintCharacterSpec>;
  propDef?: Partial<BlueprintPropSpec>;
  backgroundDef?: BlueprintAssetLibraryBackground;
  extraMedia?: Record<string, { dataUri: string }>;
  vaultItem: CustomAssetVaultItem;
}

export function slugifyRigId(raw: string, fallback = 'rig_asset'): string {
  const cleaned = (raw || '')
    .trim()
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 44);
  return cleaned || `${fallback}_${Date.now().toString(36)}`;
}

function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function estimateDataUriBytes(dataUri: string): number {
  if (!dataUri) return 0;
  const commaIdx = dataUri.indexOf(',');
  const b64Len = commaIdx >= 0 ? dataUri.length - commaIdx - 1 : dataUri.length;
  return Math.ceil((b64Len * 3) / 4);
}

/**
 * Computes aspect-preserving target dimensions capped at `maxDim` without upscaling.
 */
export function computeTargetResizeDimensions(
  srcW: number,
  srcH: number,
  maxDim: number,
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(Number.isFinite(srcW) ? srcW : 1));
  const safeH = Math.max(1, Math.round(Number.isFinite(srcH) ? srcH : 1));
  const safeCap = Math.max(32, Math.round(Number.isFinite(maxDim) ? maxDim : RIG_STUDIO_MAX_SPRITE_DIM));
  const longest = Math.max(safeW, safeH);
  if (longest <= safeCap) {
    return { width: safeW, height: safeH };
  }
  const ratio = safeCap / longest;
  return {
    width: Math.max(2, Math.round(safeW * ratio)),
    height: Math.max(2, Math.round(safeH * ratio)),
  };
}

/**
 * Clamps normalized crop box coordinates strictly within [0..1] image space.
 */
export function clampNormalizedCropRect(rect: RigCropRegionSpec): RigCropRegionSpec {
  const minSpan = 0.05;
  const x = clampNum(rect.x, 0, 1 - minSpan);
  const y = clampNum(rect.y, 0, 1 - minSpan);
  const w = clampNum(rect.w, minSpan, 1 - x);
  const h = clampNum(rect.h, minSpan, 1 - y);
  const cleanId = slugifyRigId(rect.id || rect.label, rect.category === 'prop' ? 'prop' : 'char');
  return {
    ...rect,
    id: cleanId,
    label: (rect.label || cleanId).trim().slice(0, 48),
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    w: Number(w.toFixed(4)),
    h: Number(h.toFixed(4)),
    scale:
      typeof rect.scale === 'number' && Number.isFinite(rect.scale)
        ? clampNum(rect.scale, 0.35, 2.5)
        : 1,
  };
}

/**
 * Pure iterative border flood-fill alpha cutout on RGBA pixel data.
 * Samples corner background tone, removes connected background pixels within `tolerance`
 * (0..120), and smooths a 1-px fringe without any `ctx.filter` or `shadowBlur`.
 */
export function applyEdgeChromaFloodMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  opts?: { tolerance?: number; featherAlpha?: boolean },
): { removedPixels: number; hadPreexistingAlpha: boolean } {
  const totalPixels = width * height;
  if (width < 2 || height < 2 || rgba.length < totalPixels * 4) {
    return { removedPixels: 0, hadPreexistingAlpha: false };
  }

  // Check if image corners already carry clean alpha transparency
  const cornerIdx = [
    0,
    (width - 1) * 4,
    (height - 1) * width * 4,
    ((height - 1) * width + (width - 1)) * 4,
  ];
  let transparentCorners = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let opaqueSamples = 0;
  for (const idx of cornerIdx) {
    const a = rgba[idx + 3];
    if (a < 24) {
      transparentCorners += 1;
    } else {
      sumR += rgba[idx];
      sumG += rgba[idx + 1];
      sumB += rgba[idx + 2];
      opaqueSamples += 1;
    }
  }

  // If image already has transparent corners and majority of border is already transparent, preserve alpha
  if (transparentCorners >= 3) {
    return { removedPixels: 0, hadPreexistingAlpha: true };
  }

  const refR = opaqueSamples > 0 ? Math.round(sumR / opaqueSamples) : 255;
  const refG = opaqueSamples > 0 ? Math.round(sumG / opaqueSamples) : 255;
  const refB = opaqueSamples > 0 ? Math.round(sumB / opaqueSamples) : 255;

  const tol = clampNum(opts?.tolerance ?? 38, 6, 135);
  const tolSq = tol * tol * 3;
  const featherTolSq = Math.min(255 * 255 * 3, (tol + 16) * (tol + 16) * 3);

  const visited = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const enqueueIfBg = (px: number, py: number) => {
    const pIdx = py * width + px;
    if (visited[pIdx]) return;
    const o = pIdx * 4;
    const a = rgba[o + 3];
    if (a < 16) {
      visited[pIdx] = 1;
      queue[tail++] = pIdx;
      return;
    }
    const dr = rgba[o] - refR;
    const dg = rgba[o + 1] - refG;
    const db = rgba[o + 2] - refB;
    const distSq = dr * dr + dg * dg + db * db;
    if (distSq <= tolSq) {
      visited[pIdx] = 1;
      queue[tail++] = pIdx;
    }
  };

  for (let x = 0; x < width; x++) {
    enqueueIfBg(x, 0);
    enqueueIfBg(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    enqueueIfBg(0, y);
    enqueueIfBg(width - 1, y);
  }

  let removedPixels = 0;
  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % width;
    const cy = (cur - cx) / width;
    const off = cur * 4;
    if (rgba[off + 3] > 0) {
      rgba[off + 3] = 0;
      removedPixels += 1;
    }
    if (cx > 0) enqueueIfBg(cx - 1, cy);
    if (cx + 1 < width) enqueueIfBg(cx + 1, cy);
    if (cy > 0) enqueueIfBg(cx, cy - 1);
    if (cy + 1 < height) enqueueIfBg(cx, cy + 1);
  }

  // Optional 1-pixel edge alpha softening directly adjacent to cut boundary
  if (opts?.featherAlpha !== false && removedPixels > 0) {
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        if (visited[idx]) continue;
        const off = idx * 4;
        if (rgba[off + 3] === 0) continue;
        const touchesRemoved =
          visited[idx - 1] || visited[idx + 1] || visited[idx - width] || visited[idx + width];
        if (!touchesRemoved) continue;
        const dr = rgba[off] - refR;
        const dg = rgba[off + 1] - refG;
        const db = rgba[off + 2] - refB;
        const distSq = dr * dr + dg * dg + db * db;
        if (distSq <= featherTolSq) {
          const factor = Math.max(0.2, Math.min(0.85, (distSq - tolSq) / Math.max(1, featherTolSq - tolSq)));
          rgba[off + 3] = Math.round(rgba[off + 3] * factor);
        }
      }
    }
  }

  return { removedPixels, hadPreexistingAlpha: transparentCorners > 0 };
}

/**
 * Splits a full-scene image height into 3 overlapping horizontal depth bands
 * (`far`, `mid`, `fg`) for 60 FPS 2.5D parallax camera drift.
 */
export function computeParallaxBandRects(
  width: number,
  height: number,
  opts?: { skySplit?: number; fgSplit?: number },
): ParallaxBandGeometry[] {
  const safeW = Math.max(16, Math.round(width));
  const safeH = Math.max(16, Math.round(height));
  const skySplit = clampNum(opts?.skySplit ?? 0.42, 0.2, 0.65);
  const fgSplit = clampNum(opts?.fgSplit ?? 0.78, skySplit + 0.12, 0.92);

  // Far horizon band: top -> slightly below skySplit so panning never exposes seams
  const farEndNorm = Math.min(1, skySplit + 0.06);
  const midStartNorm = Math.max(0, skySplit - 0.05);
  const midEndNorm = Math.min(1, fgSplit + 0.05);
  const fgStartNorm = Math.max(0, fgSplit - 0.03);

  const farSrcY = 0;
  const farSrcH = Math.max(4, Math.round(safeH * farEndNorm));

  const midSrcY = Math.round(safeH * midStartNorm);
  const midSrcH = Math.max(4, Math.round(safeH * (midEndNorm - midStartNorm)));

  const fgSrcY = Math.round(safeH * fgStartNorm);
  const fgSrcH = Math.max(4, safeH - fgSrcY);

  return [
    {
      role: 'far',
      srcY: farSrcY,
      srcH: farSrcH,
      yPercent: Number(((farEndNorm * 100) / 2).toFixed(2)),
      hPercent: Number((farEndNorm * 100 + 2).toFixed(2)),
      parallaxSpeed: 0.15,
      zIndex: -30,
    },
    {
      role: 'mid',
      srcY: midSrcY,
      srcH: midSrcH,
      yPercent: Number((((midStartNorm + midEndNorm) * 100) / 2).toFixed(2)),
      hPercent: Number(((midEndNorm - midStartNorm) * 100 + 2).toFixed(2)),
      parallaxSpeed: 0.55,
      zIndex: -20,
    },
    {
      role: 'fg',
      srcY: fgSrcY,
      srcH: fgSrcH,
      yPercent: Number((((fgStartNorm + 1) * 100) / 2).toFixed(2)),
      hPercent: Number(((1 - fgStartNorm) * 100 + 2).toFixed(2)),
      parallaxSpeed: 0.95,
      zIndex: 60,
    },
  ];
}

function fitSpriteBox(imgW: number, imgH: number, maxBoxW: number, maxBoxH: number) {
  const aspect = Math.max(0.15, imgW / Math.max(1, imgH));
  let w = maxBoxW;
  let h = w / aspect;
  if (h > maxBoxH) {
    h = maxBoxH;
    w = h * aspect;
  }
  return {
    w: Math.round(w),
    h: Math.round(h),
  };
}

export function buildRiggedCharacterDef(params: {
  id: string;
  label: string;
  mediaKey: string;
  mediaDataUri: string;
  width: number;
  height: number;
  facing?: RigFacingDirection;
  scale?: number;
  sourceFile?: string;
}): BuiltRigAssetOutput {
  const cleanId = slugifyRigId(params.id || params.label, 'char');
  const cleanLabel = (params.label || cleanId).trim();
  const cleanMediaKey = slugifyRigId(params.mediaKey || `${cleanId}_sprite`, 'sprite');
  const mediaRef = `#/assetLibrary/media/${cleanMediaKey}`;
  const fitted = fitSpriteBox(params.width, params.height, 102, 168);

  const customShapes: BlueprintCustomShape[] = [
    {
      id: `${cleanId}_sprite`,
      kind: 'image',
      src: mediaRef,
      x: 0,
      y: 0,
      w: fitted.w,
      h: fitted.h,
      fit: 'contain',
      partRole: 'head',
    },
  ];

  const characterDef: Partial<BlueprintCharacterSpec> = {
    id: cleanId,
    characterId: cleanId,
    name: cleanLabel,
    role: 'narrator',
    style: 'custom',
    facing: params.facing || 'front',
    pose: 'standing',
    action: 'idle',
    expression: 'confident',
    scale: clampNum(params.scale ?? 1.0, 0.45, 2.2),
    autoLimbs: false,
    autoTalkSwap: false,
    lockFeetToGround: true,
    customShapes,
  };

  const now = Date.now();
  return {
    id: cleanId,
    label: cleanLabel,
    category: 'characters',
    mediaKey: cleanMediaKey,
    mediaDataUri: params.mediaDataUri,
    width: params.width,
    height: params.height,
    approxBytes: estimateDataUriBytes(params.mediaDataUri),
    characterDef,
    vaultItem: {
      compositeKey: `characters:${cleanId.toLowerCase()}`,
      id: cleanId,
      category: 'characters',
      label: cleanLabel,
      sourceFile: params.sourceFile || 'Rig Studio',
      shapeCount: 1,
      updatedAt: now,
      createdAt: now,
      payload: characterDef,
      mediaDeps: {
        [cleanMediaKey]: { dataUri: params.mediaDataUri },
      },
    },
  };
}

export function buildRiggedPropDef(params: {
  id: string;
  label: string;
  mediaKey: string;
  mediaDataUri: string;
  width: number;
  height: number;
  scale?: number;
  sourceFile?: string;
}): BuiltRigAssetOutput {
  const cleanId = slugifyRigId(params.id || params.label, 'prop');
  const cleanLabel = (params.label || cleanId).trim();
  const cleanMediaKey = slugifyRigId(params.mediaKey || `${cleanId}_prop`, 'prop');
  const mediaRef = `#/assetLibrary/media/${cleanMediaKey}`;
  const fitted = fitSpriteBox(params.width, params.height, 100, 100);

  const customShapes: BlueprintCustomShape[] = [
    {
      id: `${cleanId}_img`,
      kind: 'image',
      src: mediaRef,
      x: 0,
      y: 0,
      w: fitted.w,
      h: fitted.h,
      fit: 'contain',
    },
  ];

  const propDef: Partial<BlueprintPropSpec> = {
    type: 'custom',
    id: cleanId,
    propId: cleanId,
    label: cleanLabel,
    scale: clampNum(params.scale ?? 1.0, 0.35, 2.5),
    lockFeetToGround: true,
    customShapes,
  };

  const now = Date.now();
  return {
    id: cleanId,
    label: cleanLabel,
    category: 'props',
    mediaKey: cleanMediaKey,
    mediaDataUri: params.mediaDataUri,
    width: params.width,
    height: params.height,
    approxBytes: estimateDataUriBytes(params.mediaDataUri),
    propDef,
    vaultItem: {
      compositeKey: `props:${cleanId.toLowerCase()}`,
      id: cleanId,
      category: 'props',
      label: cleanLabel,
      sourceFile: params.sourceFile || 'Rig Studio',
      shapeCount: 1,
      updatedAt: now,
      createdAt: now,
      payload: propDef,
      mediaDeps: {
        [cleanMediaKey]: { dataUri: params.mediaDataUri },
      },
    },
  };
}

export function buildParallaxSceneBackgroundDef(params: {
  id: string;
  label: string;
  bands: Array<{
    geometry: ParallaxBandGeometry;
    mediaKey: string;
    dataUri: string;
  }>;
  width: number;
  height: number;
  canvasBaseColor?: string;
  sourceFile?: string;
}): BuiltRigAssetOutput {
  const cleanId = slugifyRigId(params.id || params.label, 'scene_bg');
  const cleanLabel = (params.label || cleanId).trim();
  const extraMedia: Record<string, { dataUri: string }> = {};
  const backgroundShapes: BlueprintCustomShape[] = params.bands.map((band) => {
    const mKey = slugifyRigId(band.mediaKey, `bg_${band.geometry.role}`);
    extraMedia[mKey] = { dataUri: band.dataUri };
    return {
      id: `${cleanId}_${band.geometry.role}`,
      kind: 'image',
      src: `#/assetLibrary/media/${mKey}`,
      anchor: 'center',
      x: 50,
      y: band.geometry.yPercent,
      w: 112,
      h: band.geometry.hPercent,
      fit: 'cover',
      parallaxSpeed: band.geometry.parallaxSpeed,
      zIndex: band.geometry.zIndex,
    };
  });

  const backgroundDef: BlueprintAssetLibraryBackground = {
    background: 'blank_canvas',
    canvasBaseColor: params.canvasBaseColor || '#0F172A',
    backgroundShapes,
  };

  const primaryBand = params.bands[0];
  const totalBytes = params.bands.reduce((acc, b) => acc + estimateDataUriBytes(b.dataUri), 0);
  const now = Date.now();

  return {
    id: cleanId,
    label: cleanLabel,
    category: 'backgrounds',
    mediaKey: primaryBand ? slugifyRigId(primaryBand.mediaKey, `${cleanId}_far`) : `${cleanId}_far`,
    mediaDataUri: primaryBand?.dataUri || '',
    width: params.width,
    height: params.height,
    approxBytes: totalBytes,
    backgroundDef,
    extraMedia,
    vaultItem: {
      compositeKey: `backgrounds:${cleanId.toLowerCase()}`,
      id: cleanId,
      category: 'backgrounds',
      label: cleanLabel,
      sourceFile: params.sourceFile || 'Rig Studio (2.5D Parallax)',
      shapeCount: backgroundShapes.length,
      updatedAt: now,
      createdAt: now,
      payload: backgroundDef,
      mediaDeps: extraMedia,
    },
  };
}

// ============================================================================
// Browser Canvas Image Load & Compression Helpers (Safe No-Op Guard in Node)
// ============================================================================

function readBlobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader === 'undefined') {
    return Promise.reject(new Error('FileReader unavailable in this environment.'));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result) {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file bytes into Data URL.'));
      }
    };
    reader.onerror = () => {
      reject(new Error('Could not read selected file (Android storage permission expired or unreadable).'));
    };
    reader.readAsDataURL(blob);
  });
}

export async function loadImageBitmapOrElementFromSource(
  source: File | Blob | string,
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) => void; dispose: () => void }> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('Image canvas processing requires a browser environment.');
  }

  let objectUrl: string | null = null;
  let imgUrl: string;
  if (typeof source === 'string') {
    imgUrl = source;
  } else {
    // Eagerly read File/Blob into an in-memory Data URL so Android Downloads / SAF content://
    // streams cannot expire or stall during <img> decode.
    try {
      imgUrl = await readBlobToDataUrl(source);
    } catch {
      objectUrl = URL.createObjectURL(source);
      imgUrl = objectUrl;
    }
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      if (/^https?:\/\//i.test(imgUrl)) {
        el.crossOrigin = 'anonymous';
      }
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = imgUrl;
    });
    if (typeof img.decode === 'function') {
      await img.decode().catch(() => {});
    }

    return {
      width: img.naturalWidth || img.width || 512,
      height: img.naturalHeight || img.height || 512,
      draw: (ctx, sx, sy, sw, sh, dx, dy, dw, dh) => {
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
      },
      dispose: () => {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      },
    };
  } catch (err) {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export function encodeCanvasUnderBudget(
  canvas: HTMLCanvasElement,
  targetBytes = RIG_STUDIO_TARGET_MAX_BYTES,
): { dataUri: string; approxBytes: number; format: 'webp' | 'png' } {
  const qualities = [0.84, 0.72, 0.58, 0.44];
  for (const q of qualities) {
    const webp = canvas.toDataURL('image/webp', q);
    if (webp.startsWith('data:image/webp')) {
      const bytes = estimateDataUriBytes(webp);
      if (bytes <= targetBytes || q === qualities[qualities.length - 1]) {
        return { dataUri: webp, approxBytes: bytes, format: 'webp' };
      }
    }
  }
  const png = canvas.toDataURL('image/png');
  return {
    dataUri: png,
    approxBytes: estimateDataUriBytes(png),
    format: 'png',
  };
}

export async function processSingleSubjectImageInBrowser(params: {
  source: File | Blob | string;
  id: string;
  label: string;
  category: 'character' | 'prop';
  facing?: RigFacingDirection;
  scale?: number;
  removeBackground?: boolean;
  bgTolerance?: number;
  sourceFile?: string;
}): Promise<BuiltRigAssetOutput> {
  if (typeof document === 'undefined') {
    throw new Error('Browser canvas unavailable');
  }
  const loaded = await loadImageBitmapOrElementFromSource(params.source);
  try {
    const { width, height } = computeTargetResizeDimensions(
      loaded.width,
      loaded.height,
      RIG_STUDIO_MAX_SPRITE_DIM,
    );
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    loaded.draw(ctx, 0, 0, loaded.width, loaded.height, 0, 0, width, height);

    if (params.removeBackground !== false) {
      const imgData = ctx.getImageData(0, 0, width, height);
      applyEdgeChromaFloodMask(imgData.data, width, height, {
        tolerance: params.bgTolerance ?? 38,
        featherAlpha: true,
      });
      ctx.putImageData(imgData, 0, 0);
    }

    const encoded = encodeCanvasUnderBudget(canvas, RIG_STUDIO_TARGET_MAX_BYTES);
    const mediaKey = `${slugifyRigId(params.id || params.label, params.category)}_sprite`;
    if (params.category === 'prop') {
      return buildRiggedPropDef({
        id: params.id,
        label: params.label,
        mediaKey,
        mediaDataUri: encoded.dataUri,
        width,
        height,
        scale: params.scale,
        sourceFile: params.sourceFile,
      });
    }
    return buildRiggedCharacterDef({
      id: params.id,
      label: params.label,
      mediaKey,
      mediaDataUri: encoded.dataUri,
      width,
      height,
      facing: params.facing,
      scale: params.scale,
      sourceFile: params.sourceFile,
    });
  } finally {
    loaded.dispose();
  }
}

export async function processMultiSubjectCropsInBrowser(params: {
  source: File | Blob | string;
  regions: RigCropRegionSpec[];
  removeBackground?: boolean;
  bgTolerance?: number;
  sourceFile?: string;
}): Promise<BuiltRigAssetOutput[]> {
  if (typeof document === 'undefined') {
    throw new Error('Browser canvas unavailable');
  }
  const loaded = await loadImageBitmapOrElementFromSource(params.source);
  try {
    const out: BuiltRigAssetOutput[] = [];
    for (const rawRegion of params.regions.slice(0, MAX_RIG_SPRITES_PER_PROJECT)) {
      const region = clampNormalizedCropRect(rawRegion);
      const sx = Math.floor(region.x * loaded.width);
      const sy = Math.floor(region.y * loaded.height);
      const sw = Math.max(8, Math.round(region.w * loaded.width));
      const sh = Math.max(8, Math.round(region.h * loaded.height));
      const { width, height } = computeTargetResizeDimensions(sw, sh, RIG_STUDIO_MAX_SPRITE_DIM);

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) continue;

      loaded.draw(ctx, sx, sy, sw, sh, 0, 0, width, height);
      if (params.removeBackground !== false) {
        const imgData = ctx.getImageData(0, 0, width, height);
        applyEdgeChromaFloodMask(imgData.data, width, height, {
          tolerance: params.bgTolerance ?? 38,
          featherAlpha: true,
        });
        ctx.putImageData(imgData, 0, 0);
      }

      const encoded = encodeCanvasUnderBudget(canvas, RIG_STUDIO_TARGET_MAX_BYTES);
      const mediaKey = `${region.id}_cutout`;
      if (region.category === 'prop') {
        out.push(
          buildRiggedPropDef({
            id: region.id,
            label: region.label,
            mediaKey,
            mediaDataUri: encoded.dataUri,
            width,
            height,
            scale: region.scale,
            sourceFile: params.sourceFile,
          }),
        );
      } else {
        out.push(
          buildRiggedCharacterDef({
            id: region.id,
            label: region.label,
            mediaKey,
            mediaDataUri: encoded.dataUri,
            width,
            height,
            facing: region.facing,
            scale: region.scale,
            sourceFile: params.sourceFile,
          }),
        );
      }
    }
    return out;
  } finally {
    loaded.dispose();
  }
}

export async function processFullSceneParallaxInBrowser(params: {
  source: File | Blob | string;
  id: string;
  label: string;
  skySplit?: number;
  fgSplit?: number;
  canvasBaseColor?: string;
  sourceFile?: string;
}): Promise<BuiltRigAssetOutput> {
  if (typeof document === 'undefined') {
    throw new Error('Browser canvas unavailable');
  }
  const loaded = await loadImageBitmapOrElementFromSource(params.source);
  try {
    const { width, height } = computeTargetResizeDimensions(
      loaded.width,
      loaded.height,
      RIG_STUDIO_MAX_SCENE_DIM,
    );
    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = width;
    fullCanvas.height = height;
    const fullCtx = fullCanvas.getContext('2d');
    if (!fullCtx) throw new Error('Canvas 2D context unavailable.');
    loaded.draw(fullCtx, 0, 0, loaded.width, loaded.height, 0, 0, width, height);

    const geometries = computeParallaxBandRects(width, height, {
      skySplit: params.skySplit,
      fgSplit: params.fgSplit,
    });
    const cleanId = slugifyRigId(params.id || params.label, 'scene');
    const bands: Array<{
      geometry: ParallaxBandGeometry;
      mediaKey: string;
      dataUri: string;
    }> = [];

    for (const geom of geometries) {
      const bandCanvas = document.createElement('canvas');
      bandCanvas.width = width;
      bandCanvas.height = geom.srcH;
      const bCtx = bandCanvas.getContext('2d');
      if (!bCtx) continue;

      if (geom.role === 'fg') {
        // Soft vertical feather fade on foreground strip top edge so mid layer blends seamlessly
        bCtx.drawImage(fullCanvas, 0, geom.srcY, width, geom.srcH, 0, 0, width, geom.srcH);
        const fadeH = Math.max(8, Math.round(geom.srcH * 0.18));
        bCtx.save();
        bCtx.globalCompositeOperation = 'destination-in';
        const grad = bCtx.createLinearGradient(0, 0, 0, fadeH);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(0,0,0,1)');
        bCtx.fillStyle = grad;
        bCtx.fillRect(0, 0, width, fadeH);
        bCtx.fillStyle = 'rgba(0,0,0,1)';
        bCtx.fillRect(0, fadeH, width, Math.max(0, geom.srcH - fadeH));
        bCtx.restore();
      } else {
        bCtx.drawImage(fullCanvas, 0, geom.srcY, width, geom.srcH, 0, 0, width, geom.srcH);
      }

      const encoded = encodeCanvasUnderBudget(bandCanvas, RIG_STUDIO_TARGET_MAX_BYTES);
      bands.push({
        geometry: geom,
        mediaKey: `${cleanId}_${geom.role}`,
        dataUri: encoded.dataUri,
      });
    }

    return buildParallaxSceneBackgroundDef({
      id: cleanId,
      label: params.label,
      bands,
      width,
      height,
      canvasBaseColor: params.canvasBaseColor,
      sourceFile: params.sourceFile,
    });
  } finally {
    loaded.dispose();
  }
}
