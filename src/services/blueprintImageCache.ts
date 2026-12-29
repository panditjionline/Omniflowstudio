/**
 * Unified Byte-Budgeted Shared Image LRU Cache for OmniFlow Studio
 *
 * Replaces the 3 separate 96-entry count-only caches (sprites, shapes, 2.5D layers)
 * with ONE shared memory-safe cache keyed by normalized URL:
 *   - Adaptive RAM budget: 96 MB on mobile devices, 256 MB on desktop (configurable)
 *   - Exact RGBA byte accounting: width * height * 4
 *   - Ref-counting (`pinCount` + active frame guard via `beginBlueprintImageFrame` /
 *     `endBlueprintImageFrame`) so bitmaps are NEVER closed or revoked mid-draw
 *   - Off-main-thread `createImageBitmap` decoding for raster data/blob URLs where supported,
 *     with automatic `ImageBitmap.close()` on eviction and graceful `HTMLImageElement` fallback
 */

export type BlueprintDecodedImage = HTMLImageElement | ImageBitmap;

export const MOBILE_IMAGE_CACHE_BUDGET_BYTES = 96 * 1024 * 1024; // 96 MB
export const DESKTOP_IMAGE_CACHE_BUDGET_BYTES = 256 * 1024 * 1024; // 256 MB

type CacheStatus = 'loading' | 'ready' | 'error';

interface BlueprintImageCacheEntry {
  key: string;
  status: CacheStatus;
  image: BlueprintDecodedImage | null;
  width: number;
  height: number;
  byteSize: number;
  pinCount: number;
  lastUsedAt: number;
}

export interface BlueprintImageCacheStats {
  entryCount: number;
  readyCount: number;
  loadingCount: number;
  errorCount: number;
  currentBytes: number;
  budgetBytes: number;
  pinnedCount: number;
  frameActiveDepth: number;
  evictionCount: number;
}

function detectMobileImageBudget(): number {
  if (typeof navigator === 'undefined') return DESKTOP_IMAGE_CACHE_BUDGET_BYTES;
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory) && nav.deviceMemory <= 4) {
    return MOBILE_IMAGE_CACHE_BUDGET_BYTES;
  }
  const ua = typeof nav.userAgent === 'string' ? nav.userAgent : '';
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) {
    return MOBILE_IMAGE_CACHE_BUDGET_BYTES;
  }
  if (
    typeof window !== 'undefined' &&
    typeof nav.maxTouchPoints === 'number' &&
    nav.maxTouchPoints >= 2 &&
    window.innerWidth <= 900
  ) {
    return MOBILE_IMAGE_CACHE_BUDGET_BYTES;
  }
  return DESKTOP_IMAGE_CACHE_BUDGET_BYTES;
}

let customBudgetOverrideBytes: number | null = null;
let currentBytes = 0;
let evictionCount = 0;
let accessSeq = 0;
let frameDepth = 0;

const cache = new Map<string, BlueprintImageCacheEntry>();
const activeFramePins = new Set<string>();
const loadListeners = new Set<() => void>();
const inFlightPromises = new Map<string, Promise<BlueprintDecodedImage | null>>();
const mediaRefAliases = new Map<string, string>();

function normalizeMediaRefAliasKey(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const m =
    trimmed.match(/^#\/assetLibrary\/media\/([^/\s]+)$/i) ||
    trimmed.match(/^media:([^\s]+)$/i);
  return m ? m[1].toLowerCase() : null;
}

/**
 * Registers a normalized image URL alias for an `#/assetLibrary/media/<key>` / `media:<key>` ref
 * so synchronous Canvas draws share the exact LRU cache key created during shot preloading.
 */
export function registerBlueprintMediaRefAlias(refKey: string, normalizedUrl: string): void {
  const cleanKey = refKey.trim().toLowerCase();
  if (!cleanKey || !normalizedUrl) return;
  mediaRefAliases.set(cleanKey, normalizedUrl);
}

/**
 * Resolves `#/assetLibrary/media/<key>` or `media:<key>` to its registered normalized cache URL.
 */
export function resolveBlueprintMediaRefAlias(rawSrc?: string | null): string | null {
  const aliasKey = normalizeMediaRefAliasKey(rawSrc);
  if (!aliasKey) return null;
  return mediaRefAliases.get(aliasKey) ?? null;
}

export function clearBlueprintMediaRefAliases(): void {
  mediaRefAliases.clear();
}

export function getBlueprintImageCacheBudgetBytes(): number {
  if (customBudgetOverrideBytes !== null && customBudgetOverrideBytes > 0) {
    return customBudgetOverrideBytes;
  }
  return detectMobileImageBudget();
}

export function setBlueprintImageCacheBudgetBytes(budgetBytes: number | null): void {
  if (budgetBytes === null) {
    customBudgetOverrideBytes = null;
  } else if (typeof budgetBytes === 'number' && Number.isFinite(budgetBytes) && budgetBytes > 0) {
    customBudgetOverrideBytes = Math.round(budgetBytes);
  }
  evictBlueprintImagesIfNeeded(0);
}

export function getDecodedImageDimensions(img?: BlueprintDecodedImage | null): { width: number; height: number } {
  if (!img) return { width: 0, height: 0 };
  if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) {
    return {
      width: img.naturalWidth || img.width || 0,
      height: img.naturalHeight || img.height || 0,
    };
  }
  // ImageBitmap or mock image object
  const anyImg = img as unknown as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
  const w = typeof anyImg.naturalWidth === 'number' && anyImg.naturalWidth > 0
    ? anyImg.naturalWidth
    : typeof anyImg.width === 'number'
      ? anyImg.width
      : 0;
  const h = typeof anyImg.naturalHeight === 'number' && anyImg.naturalHeight > 0
    ? anyImg.naturalHeight
    : typeof anyImg.height === 'number'
      ? anyImg.height
      : 0;
  return { width: w, height: h };
}

export function isDecodedImageReady(img?: BlueprintDecodedImage | null): boolean {
  if (!img) return false;
  if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) {
    return img.complete && img.naturalWidth > 0;
  }
  const dims = getDecodedImageDimensions(img);
  return dims.width > 0 && dims.height > 0;
}

export function estimateDecodedImageBytes(width: number, height: number): number {
  const safeW = Math.max(0, Math.round(width || 0));
  const safeH = Math.max(0, Math.round(height || 0));
  return safeW * safeH * 4;
}

function disposeDecodedImage(img: BlueprintDecodedImage | null): void {
  if (!img) return;
  try {
    if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
      img.close();
      return;
    }
    const maybeClosable = img as unknown as { close?: () => void };
    if (typeof maybeClosable.close === 'function' && !(typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement)) {
      maybeClosable.close();
      return;
    }
    if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) {
      img.onload = null;
      img.onerror = null;
      img.src = '';
    }
  } catch {
    // ignore cleanup errors on already-closed bitmaps
  }
}

export function subscribeBlueprintImageLoads(listener: () => void): () => void {
  loadListeners.add(listener);
  return () => {
    loadListeners.delete(listener);
  };
}

export function notifyBlueprintImageLoaded(): void {
  loadListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  });
}

function touchEntry(entry: BlueprintImageCacheEntry): void {
  entry.lastUsedAt = ++accessSeq;
  // Refresh Map insertion order for O(1) oldest-first LRU iteration
  cache.delete(entry.key);
  cache.set(entry.key, entry);
  if (frameDepth > 0) {
    activeFramePins.add(entry.key);
  }
}

/**
 * Mark the start of a Canvas frame render so any image drawn during this frame
 * is protected from LRU eviction until `endBlueprintImageFrame()` runs.
 */
export function beginBlueprintImageFrame(): void {
  frameDepth += 1;
}

/**
 * Mark the end of a Canvas frame render and flush any deferred evictions once
 * the outermost render frame completes.
 */
export function endBlueprintImageFrame(): void {
  if (frameDepth > 0) {
    frameDepth -= 1;
  }
  if (frameDepth === 0) {
    activeFramePins.clear();
    evictBlueprintImagesIfNeeded(0);
  }
}

export function pinBlueprintImage(key: string): void {
  const entry = cache.get(key);
  if (!entry) return;
  entry.pinCount += 1;
  entry.lastUsedAt = ++accessSeq;
}

export function unpinBlueprintImage(key: string): void {
  const entry = cache.get(key);
  if (!entry) return;
  if (entry.pinCount > 0) entry.pinCount -= 1;
}

/**
 * Evict least-recently-used unpinned entries until `currentBytes + incomingBytes <= budgetBytes`.
 * Never evicts entries that are actively pinned (`pinCount > 0` or drawn in the current frame).
 */
export function evictBlueprintImagesIfNeeded(incomingBytes = 0): number {
  const budget = getBlueprintImageCacheBudgetBytes();
  const target = Math.max(0, budget - Math.max(0, incomingBytes));
  if (currentBytes <= target) return 0;

  let evicted = 0;
  for (const [key, entry] of Array.from(cache.entries())) {
    if (currentBytes <= target) break;
    if (entry.status !== 'ready') continue;
    if (entry.pinCount > 0 || activeFramePins.has(key)) continue;
    cache.delete(key);
    currentBytes = Math.max(0, currentBytes - entry.byteSize);
    disposeDecodedImage(entry.image);
    entry.image = null;
    evicted += 1;
    evictionCount += 1;
  }
  return evicted;
}

/**
 * Release all decoded images NOT present in `keepKeys` (unless actively pinned or mid-frame).
 * Used by the rolling `Shot i + Shot i+1` preload window to free memory from `Shot <= i-2`.
 */
export function releaseUnusedBlueprintImages(keepKeys: Set<string>): number {
  let released = 0;
  for (const [key, entry] of Array.from(cache.entries())) {
    if (keepKeys.has(key)) continue;
    if (entry.pinCount > 0 || activeFramePins.has(key)) continue;
    if (entry.status === 'loading') continue;
    cache.delete(key);
    if (entry.status === 'ready') {
      currentBytes = Math.max(0, currentBytes - entry.byteSize);
      disposeDecodedImage(entry.image);
      entry.image = null;
      released += 1;
      evictionCount += 1;
    }
  }
  return released;
}

export function clearBlueprintImageCache(): void {
  for (const entry of Array.from(cache.values())) {
    if (entry.pinCount > 0 || activeFramePins.has(entry.key)) continue;
    disposeDecodedImage(entry.image);
    cache.delete(entry.key);
    currentBytes = Math.max(0, currentBytes - entry.byteSize);
  }
  if (cache.size === 0) {
    currentBytes = 0;
    inFlightPromises.clear();
  }
}

export function storeDecodedBlueprintImage(key: string, image: BlueprintDecodedImage): void {
  const dims = getDecodedImageDimensions(image);
  const byteSize = estimateDecodedImageBytes(dims.width, dims.height);
  const prev = cache.get(key);
  if (prev) {
    if (prev.status === 'ready') {
      currentBytes = Math.max(0, currentBytes - prev.byteSize);
      if (prev.image && prev.image !== image) {
        disposeDecodedImage(prev.image);
      }
    }
    prev.status = 'ready';
    prev.image = image;
    prev.width = dims.width;
    prev.height = dims.height;
    prev.byteSize = byteSize;
    touchEntry(prev);
  } else {
    evictBlueprintImagesIfNeeded(byteSize);
    const entry: BlueprintImageCacheEntry = {
      key,
      status: 'ready',
      image,
      width: dims.width,
      height: dims.height,
      byteSize,
      pinCount: 0,
      lastUsedAt: ++accessSeq,
    };
    cache.set(key, entry);
    if (frameDepth > 0) {
      activeFramePins.add(key);
    }
  }
  currentBytes += byteSize;
  evictBlueprintImagesIfNeeded(0);
}

export function getCachedBlueprintImage(key?: string | null): BlueprintDecodedImage | null {
  if (!key) return null;
  const entry = cache.get(key);
  if (!entry || entry.status !== 'ready' || !entry.image) return null;
  if (!isDecodedImageReady(entry.image)) return null;
  touchEntry(entry);
  return entry.image;
}

export function getBlueprintImageCacheStats(): BlueprintImageCacheStats {
  let readyCount = 0;
  let loadingCount = 0;
  let errorCount = 0;
  let pinnedCount = 0;
  for (const entry of cache.values()) {
    if (entry.status === 'ready') readyCount += 1;
    else if (entry.status === 'loading') loadingCount += 1;
    else errorCount += 1;
    if (entry.pinCount > 0 || activeFramePins.has(entry.key)) pinnedCount += 1;
  }
  return {
    entryCount: cache.size,
    readyCount,
    loadingCount,
    errorCount,
    currentBytes,
    budgetBytes: getBlueprintImageCacheBudgetBytes(),
    pinnedCount,
    frameActiveDepth: frameDepth,
    evictionCount,
  };
}

function isRasterInlineOrBlobUrl(url: string): boolean {
  if (/^data:image\/svg\+xml/i.test(url)) return false;
  if (/\.svg(\?|#|$)/i.test(url)) return false;
  return /^(data:image\/(png|jpeg|jpg|webp|gif|avif|bmp);|blob:)/i.test(url);
}

async function decodeViaImageBitmapIfSafe(url: string): Promise<ImageBitmap | null> {
  if (typeof createImageBitmap !== 'function' || typeof fetch !== 'function') return null;
  if (!isRasterInlineOrBlobUrl(url)) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size === 0 || /svg/i.test(blob.type || '')) return null;
    const bitmap = await createImageBitmap(blob);
    if (bitmap.width > 0 && bitmap.height > 0) {
      return bitmap;
    }
    bitmap.close();
  } catch {
    // Graceful fallback to HTMLImageElement decode
  }
  return null;
}

async function decodeViaHtmlImage(url: string, timeoutMs = 6000): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return null;
  return new Promise<HTMLImageElement | null>((resolve) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | number | null = null;
    const finish = (result: HTMLImageElement | null) => {
      if (done) return;
      done = true;
      if (timer !== null) {
        if (typeof window !== 'undefined') window.clearTimeout(timer as number);
        else clearTimeout(timer as ReturnType<typeof setTimeout>);
      }
      resolve(result);
    };
    timer =
      typeof window !== 'undefined'
        ? window.setTimeout(() => finish(null), timeoutMs)
        : setTimeout(() => finish(null), timeoutMs);

    try {
      const img = new Image();
      if (/^https?:\/\//i.test(url)) {
        img.crossOrigin = 'anonymous';
      }
      const finalize = () => {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          if (typeof img.decode === 'function') {
            img.decode().then(() => finish(img)).catch(() => finish(img));
          } else {
            finish(img);
          }
        } else {
          finish(null);
        }
      };
      img.onload = finalize;
      img.onerror = () => finish(null);
      img.src = url;
      if (img.complete && img.naturalWidth > 0) {
        finalize();
      }
    } catch {
      finish(null);
    }
  });
}

/**
 * Async preloader that decodes an image into the unified byte-budgeted LRU cache.
 * Uses off-main-thread `createImageBitmap` for raster data:/blob: URLs and `img.decode()`
 * for HTTPS/SVG images.
 */
export function preloadBlueprintImageUrl(
  key: string,
  timeoutMs = 6000,
): Promise<BlueprintDecodedImage | null> {
  if (!key || (typeof Image === 'undefined' && typeof createImageBitmap === 'undefined')) {
    return Promise.resolve(null);
  }
  const existing = cache.get(key);
  if (existing?.status === 'ready' && existing.image && isDecodedImageReady(existing.image)) {
    touchEntry(existing);
    return Promise.resolve(existing.image);
  }
  if (existing?.status === 'error') {
    return Promise.resolve(null);
  }
  const pending = inFlightPromises.get(key);
  if (pending) return pending;

  cache.set(key, {
    key,
    status: 'loading',
    image: null,
    width: 0,
    height: 0,
    byteSize: 0,
    pinCount: existing?.pinCount ?? 0,
    lastUsedAt: ++accessSeq,
  });

  const promise = (async () => {
    try {
      // Skip non-fetchable future `idb://` placeholders until resolved upstream
      if (/^idb:\/\//i.test(key)) {
        cache.set(key, {
          key,
          status: 'error',
          image: null,
          width: 0,
          height: 0,
          byteSize: 0,
          pinCount: cache.get(key)?.pinCount ?? 0,
          lastUsedAt: ++accessSeq,
        });
        return null;
      }
      const bitmap = await decodeViaImageBitmapIfSafe(key);
      const decoded: BlueprintDecodedImage | null =
        bitmap || (await decodeViaHtmlImage(key, timeoutMs));
      if (decoded && isDecodedImageReady(decoded)) {
        storeDecodedBlueprintImage(key, decoded);
        notifyBlueprintImageLoaded();
        return decoded;
      }
      cache.set(key, {
        key,
        status: 'error',
        image: null,
        width: 0,
        height: 0,
        byteSize: 0,
        pinCount: cache.get(key)?.pinCount ?? 0,
        lastUsedAt: ++accessSeq,
      });
      return null;
    } finally {
      inFlightPromises.delete(key);
    }
  })();

  inFlightPromises.set(key, promise);
  return promise;
}

/**
 * Synchronous lookup that kicks off background decode on cache miss (never blocks 60 FPS rendering).
 */
export function getOrRequestBlueprintImage(key?: string | null): BlueprintDecodedImage | null {
  if (!key) return null;
  const hit = getCachedBlueprintImage(key);
  if (hit) return hit;
  const existing = cache.get(key);
  if (existing?.status === 'loading' || existing?.status === 'error') {
    return null;
  }
  if (/^idb:\/\//i.test(key)) return null;
  void preloadBlueprintImageUrl(key);
  return null;
}

/**
 * Reset helper intended strictly for unit tests.
 */
export function __resetBlueprintImageCacheForTests(): void {
  for (const entry of cache.values()) {
    disposeDecodedImage(entry.image);
  }
  cache.clear();
  activeFramePins.clear();
  inFlightPromises.clear();
  mediaRefAliases.clear();
  currentBytes = 0;
  evictionCount = 0;
  frameDepth = 0;
  customBudgetOverrideBytes = null;
}
