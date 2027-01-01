/**
 * OmniFlow Batch 9 Offline 3D Texture Maps Helper (`materials[].textureMaps`):
 * - Resolves `albedo`, `normal`, and `roughness` texture sources strictly offline from:
 *   1) `assetLibrary.media[key]` (or `#/assetLibrary/media/<key>` / `media:<key>`)
 *   2) Inline `data:image/...` URIs
 *   3) Local Vault image IDs STRICTLY when `isCustomAssetVaultEnabled() === true`
 *      (when OFF, zero IndexedDB reads ever occur).
 * - Decodes and downscales cleanly to tier caps (draft 256px, balanced/master 512px, ultra 1024px)
 *   into `THREE.CanvasTexture`, pushing every GPU texture to `disposables` for clean `.dispose()`.
 */

import type * as ThreeNS from 'three';
import {
  findEnabledVaultItemById,
  getVaultItemArrayBuffer,
  getVaultItemBinaryBlob,
  isCustomAssetVaultEnabled,
} from '../../customAssetVaultService';
import { clampNumeric, isFiniteNumber } from './overrideResolver';

export interface Webgl3dTextureMapsSpec {
  albedo?: string;
  normal?: string;
  roughness?: string;
  repeat?: [number, number] | number;
  offset?: [number, number];
  normalScale?: number;
}

export interface NormalizedWebgl3dTextureMaps {
  enabled: boolean;
  albedo: string | null;
  normal: string | null;
  roughness: string | null;
  repeat: [number, number];
  offset: [number, number];
  normalScale: number;
}

export type TextureMapSourceResolution =
  | { kind: 'media'; source: string; key: string }
  | { kind: 'data_uri'; source: string }
  | { kind: 'vault'; assetId: string }
  | { kind: 'vault_disabled'; assetId: string }
  | { kind: 'missing'; raw: string };

export const WEBGL3D_TEXTURE_MAP_MAX_BY_TIER: Record<'draft' | 'balanced' | 'master' | 'ultra', number> = {
  draft: 2,
  balanced: 6,
  master: 10,
  ultra: 16,
};

export function resolveTextureMapTierDimCap(qualityMode?: string | null): number {
  const m = typeof qualityMode === 'string' ? qualityMode.trim().toLowerCase() : '';
  if (m === 'draft') return 256;
  if (m === 'ultra') return 1024;
  return 512;
}

export function resolveTextureMapTierCountCap(qualityMode?: string | null): number {
  const m = typeof qualityMode === 'string' ? qualityMode.trim().toLowerCase() : '';
  if (m === 'draft') return WEBGL3D_TEXTURE_MAP_MAX_BY_TIER.draft;
  if (m === 'master') return WEBGL3D_TEXTURE_MAP_MAX_BY_TIER.master;
  if (m === 'ultra') return WEBGL3D_TEXTURE_MAP_MAX_BY_TIER.ultra;
  return WEBGL3D_TEXTURE_MAP_MAX_BY_TIER.balanced;
}

export function normalizeWebgl3dTextureMaps(raw: unknown): NormalizedWebgl3dTextureMaps {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      enabled: false,
      albedo: null,
      normal: null,
      roughness: null,
      repeat: [1, 1],
      offset: [0, 0],
      normalScale: 1,
    };
  }
  const obj = raw as Webgl3dTextureMapsSpec;
  const pickStr = (v: unknown): string | null =>
    typeof v === 'string' && v.trim().length > 0 ? v.trim() : null;
  const albedo = pickStr(obj.albedo);
  const normal = pickStr(obj.normal);
  const roughness = pickStr(obj.roughness);

  let repeat: [number, number] = [1, 1];
  if (isFiniteNumber(obj.repeat)) {
    const r = clampNumeric(obj.repeat, 0.05, 64);
    repeat = [r, r];
  } else if (Array.isArray(obj.repeat) && obj.repeat.length >= 2) {
    repeat = [
      clampNumeric(isFiniteNumber(obj.repeat[0]) ? obj.repeat[0] : 1, 0.05, 64),
      clampNumeric(isFiniteNumber(obj.repeat[1]) ? obj.repeat[1] : 1, 0.05, 64),
    ];
  }

  let offset: [number, number] = [0, 0];
  if (Array.isArray(obj.offset) && obj.offset.length >= 2) {
    offset = [
      clampNumeric(isFiniteNumber(obj.offset[0]) ? obj.offset[0] : 0, -16, 16),
      clampNumeric(isFiniteNumber(obj.offset[1]) ? obj.offset[1] : 0, -16, 16),
    ];
  }

  const normalScale = clampNumeric(isFiniteNumber(obj.normalScale) ? obj.normalScale : 1, 0, 4);
  return {
    enabled: Boolean(albedo || normal || roughness),
    albedo,
    normal,
    roughness,
    repeat,
    offset,
    normalScale,
  };
}

function stripMediaPrefix(raw: string): string {
  return raw
    .trim()
    .replace(/^#\/assetLibrary\/media\//i, '')
    .replace(/^assetLibrary\.media\./i, '')
    .replace(/^media:/i, '')
    .trim();
}

function extractMediaEntrySrc(entry: unknown): string | null {
  if (typeof entry === 'string') {
    const t = entry.trim();
    if (!t || /^https?:\/\//i.test(t)) return null;
    return t;
  }
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    const rec = entry as { dataUrl?: unknown; dataUri?: unknown; url?: unknown; src?: unknown; svg?: unknown };
    for (const candidate of [rec.dataUrl, rec.dataUri, rec.src, rec.url]) {
      if (typeof candidate === 'string') {
        const t = candidate.trim();
        if (t && !/^https?:\/\//i.test(t)) return t;
      }
    }
    if (typeof rec.svg === 'string' && rec.svg.trim()) {
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(rec.svg.trim())}`;
    }
  }
  return null;
}

/**
 * Pure source classifier enforcing zero IndexedDB / Vault access when Vault is OFF.
 */
export function classifyTextureMapSource(
  rawRef: string,
  assetLibraryMedia?: Record<string, unknown> | null,
  vaultEnabled = isCustomAssetVaultEnabled(),
): TextureMapSourceResolution {
  const trimmed = rawRef.trim();
  if (!trimmed) return { kind: 'missing', raw: rawRef };
  if (/^data:image\//i.test(trimmed)) {
    return { kind: 'data_uri', source: trimmed };
  }
  const mediaKey = stripMediaPrefix(trimmed);
  if (assetLibraryMedia && typeof assetLibraryMedia === 'object') {
    const direct = Object.prototype.hasOwnProperty.call(assetLibraryMedia, mediaKey)
      ? assetLibraryMedia[mediaKey]
      : Object.prototype.hasOwnProperty.call(assetLibraryMedia, trimmed)
        ? assetLibraryMedia[trimmed]
        : undefined;
    const src = extractMediaEntrySrc(direct);
    if (src) {
      return { kind: 'media', source: src, key: mediaKey };
    }
  }
  // Treat unresolved non-URL identifiers (or `vault:<id>`) as potential Vault asset IDs
  if (!/^https?:\/\//i.test(trimmed)) {
    const vaultId = trimmed.replace(/^vault:/i, '').trim();
    if (!vaultEnabled) {
      return { kind: 'vault_disabled', assetId: vaultId };
    }
    return { kind: 'vault', assetId: vaultId };
  }
  return { kind: 'missing', raw: rawRef };
}

const DECODED_CANVAS_CACHE_MAX = 48;
const decodedCanvasCache = new Map<string, HTMLCanvasElement>();
const inflightDecodes = new Map<string, Promise<HTMLCanvasElement | null>>();

function storeDecodedCanvas(key: string, cvs: HTMLCanvasElement): void {
  if (decodedCanvasCache.size >= DECODED_CANVAS_CACHE_MAX) {
    const oldest = decodedCanvasCache.keys().next().value;
    if (typeof oldest === 'string') decodedCanvasCache.delete(oldest);
  }
  decodedCanvasCache.set(key, cvs);
}

function drawImageDownscaledToCanvas(
  img: HTMLImageElement,
  maxDim: number,
  targetCanvas?: HTMLCanvasElement,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const nw = Math.max(1, img.naturalWidth || img.width || 64);
  const nh = Math.max(1, img.naturalHeight || img.height || 64);
  const scale = Math.min(1, maxDim / Math.max(nw, nh));
  const w = Math.max(2, Math.round(nw * scale));
  const h = Math.max(2, Math.round(nh * scale));
  const cvs = targetCanvas ?? document.createElement('canvas');
  cvs.width = w;
  cvs.height = h;
  const ctx = cvs.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return cvs;
}

function loadBitmapToCanvasAsync(
  cacheKey: string,
  loader: () => Promise<string | null>,
  maxDim: number,
  targetCanvas: HTMLCanvasElement,
  onReady: () => void,
): void {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return;
  let p = inflightDecodes.get(cacheKey);
  if (!p) {
    p = (async () => {
      let revokeUrl: string | null = null;
      try {
        const src = await loader();
        if (!src) return null;
        if (src.startsWith('blob:')) revokeUrl = src;
        const img = new Image();
        img.crossOrigin = 'anonymous';
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Image decode failed'));
          img.src = src;
        });
        const built = drawImageDownscaledToCanvas(img, maxDim);
        if (built) storeDecodedCanvas(cacheKey, built);
        return built;
      } catch {
        return null;
      } finally {
        if (revokeUrl) {
          try {
            URL.revokeObjectURL(revokeUrl);
          } catch {
            // ignore
          }
        }
        inflightDecodes.delete(cacheKey);
      }
    })();
    inflightDecodes.set(cacheKey, p);
  }
  void p.then((built) => {
    if (!built) return;
    targetCanvas.width = built.width;
    targetCanvas.height = built.height;
    const tctx = targetCanvas.getContext('2d');
    if (tctx) {
      tctx.clearRect(0, 0, built.width, built.height);
      tctx.drawImage(built, 0, 0);
      onReady();
    }
  });
}

function createPlaceholderSeedCanvas(isSrgb: boolean): HTMLCanvasElement {
  const cvs = document.createElement('canvas');
  cvs.width = 4;
  cvs.height = 4;
  const ctx = cvs.getContext('2d');
  if (ctx) {
    ctx.fillStyle = isSrgb ? '#FFFFFF' : '#8080FF';
    ctx.fillRect(0, 0, 4, 4);
  }
  return cvs;
}

function buildSingleTextureSlot(
  THREE: typeof ThreeNS,
  rawRef: string | null,
  slot: 'albedo' | 'normal' | 'roughness',
  spec: NormalizedWebgl3dTextureMaps,
  opts: {
    maxDim: number;
    maxAnisotropy: number;
    assetLibraryMedia?: Record<string, unknown> | null;
    disposables: Array<{ dispose: () => void }>;
    counter?: { count: number };
    maxCount: number;
    onTextureUpdated?: () => void;
    onDiagnostic?: (msg: string) => void;
  },
): ThreeNS.CanvasTexture | undefined {
  if (!rawRef || typeof document === 'undefined') return undefined;
  if (opts.counter && opts.counter.count >= opts.maxCount) {
    opts.onDiagnostic?.(`Texture map cap (${opts.maxCount}) reached; skipped "${rawRef}".`);
    return undefined;
  }

  const vaultEnabled = isCustomAssetVaultEnabled();
  const resolution = classifyTextureMapSource(rawRef, opts.assetLibraryMedia, vaultEnabled);
  if (resolution.kind === 'vault_disabled') {
    opts.onDiagnostic?.(
      `Skipped Vault texture "${resolution.assetId}" because Use Vault Assets is OFF.`,
    );
    return undefined;
  }
  if (resolution.kind === 'missing') {
    opts.onDiagnostic?.(`Unresolved offline texture source "${rawRef}".`);
    return undefined;
  }

  const cacheKey = `${resolution.kind}:${
    resolution.kind === 'vault' ? resolution.assetId : resolution.source.slice(0, 96) + ':' + resolution.source.length
  }:${opts.maxDim}`;

  const isSrgb = slot === 'albedo';
  const cached = decodedCanvasCache.get(cacheKey);
  const cvs = cached
    ? (() => {
        const clone = document.createElement('canvas');
        clone.width = cached.width;
        clone.height = cached.height;
        const cctx = clone.getContext('2d');
        cctx?.drawImage(cached, 0, 0);
        return clone;
      })()
    : createPlaceholderSeedCanvas(isSrgb);

  const tex = new THREE.CanvasTexture(cvs);
  tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(spec.repeat[0], spec.repeat[1]);
  tex.offset.set(spec.offset[0], spec.offset[1]);
  tex.anisotropy = Math.max(1, Math.min(4, opts.maxAnisotropy));
  tex.needsUpdate = true;
  opts.disposables.push(tex);
  if (opts.counter) opts.counter.count += 1;

  if (!cached) {
    loadBitmapToCanvasAsync(
      cacheKey,
      async () => {
        if (resolution.kind === 'data_uri' || resolution.kind === 'media') {
          return resolution.source;
        }
        // Strictly reachable ONLY when isCustomAssetVaultEnabled() was true
        const meta = findEnabledVaultItemById(resolution.assetId);
        if (!meta) return null;
        const blob = await getVaultItemBinaryBlob(resolution.assetId);
        if (blob) return URL.createObjectURL(blob);
        const ab = await getVaultItemArrayBuffer(resolution.assetId);
        if (!ab) return null;
        return URL.createObjectURL(new Blob([ab], { type: meta.mimeType || 'image/png' }));
      },
      opts.maxDim,
      cvs,
      () => {
        tex.needsUpdate = true;
        opts.onTextureUpdated?.();
      },
    );
  }

  return tex;
}

export function buildMaterialTextureMaps(
  THREE: typeof ThreeNS,
  rawTextureMaps: unknown,
  opts: {
    qualityMode?: string | null;
    maxAnisotropy: number;
    assetLibraryMedia?: Record<string, unknown> | null;
    disposables: Array<{ dispose: () => void }>;
    counter?: { count: number };
    onTextureUpdated?: () => void;
    onDiagnostic?: (msg: string) => void;
  },
): {
  spec: NormalizedWebgl3dTextureMaps;
  albedoMap?: ThreeNS.CanvasTexture;
  normalMap?: ThreeNS.CanvasTexture;
  roughnessMap?: ThreeNS.CanvasTexture;
} {
  const spec = normalizeWebgl3dTextureMaps(rawTextureMaps);
  if (!spec.enabled) return { spec };
  const maxDim = resolveTextureMapTierDimCap(opts.qualityMode);
  const maxCount = resolveTextureMapTierCountCap(opts.qualityMode);
  const common = {
    maxDim,
    maxAnisotropy: opts.maxAnisotropy,
    assetLibraryMedia: opts.assetLibraryMedia,
    disposables: opts.disposables,
    counter: opts.counter,
    maxCount,
    onTextureUpdated: opts.onTextureUpdated,
    onDiagnostic: opts.onDiagnostic,
  };
  return {
    spec,
    albedoMap: buildSingleTextureSlot(THREE, spec.albedo, 'albedo', spec, common),
    normalMap: buildSingleTextureSlot(THREE, spec.normal, 'normal', spec, common),
    roughnessMap: buildSingleTextureSlot(THREE, spec.roughness, 'roughness', spec, common),
  };
}
