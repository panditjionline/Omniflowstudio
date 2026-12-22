import { Mp4DirectorAutoConfig } from '../types/studio';
import type { RenderAspectRatio } from './mp4DirectorService';

export interface CachedMp4RenderRecord {
  hash: string;
  blob: Blob;
  sizeBytes: number;
  specLabel: string;
  audioNote: string;
  topic: string;
  aspectRatio: RenderAspectRatio;
  savedAt: number;
}

const DB_NAME = 'omniflow_mp4_render_cache_v1';
const DB_VERSION = 1;
const STORE_NAME = 'rendered_mp4_blobs';
const MAX_CACHED_VIDEOS = 8;

/**
 * Deterministic lightweight FNV-1a 64-bit (dual 32-bit) hash of an MP4 Studio config + storyboard.
 * Used as the IndexedDB cache key so reloading the page restores the exact rendered MP4 preview
 * instantaneously without re-rendering or re-downloading.
 */
export function computeMp4ConfigHash(config: Mp4DirectorAutoConfig): string {
  const payload = JSON.stringify({
    storyboardJson: (config.storyboardJson || '').trim(),
    brandName: (config.brandName || '').trim(),
    websiteCta: (config.websiteCta || '').trim(),
    visualPreset: config.visualPreset || '',
    language: config.language || '',
    aspectRatio: config.aspectRatio || '9:16',
    recommendedBgmMode: config.recommendedBgmMode || '',
    topic: (config.topic || '').trim(),
  });

  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `mp4_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}_${payload.length}`;
}

function openMp4CacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'hash' });
        store.createIndex('savedAt', 'savedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open MP4 render cache DB'));
  });
}

export async function loadCachedMp4Render(
  hash: string,
): Promise<CachedMp4RenderRecord | null> {
  if (!hash) return null;
  try {
    const db = await openMp4CacheDb();
    const record = await new Promise<CachedMp4RenderRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(hash);
      req.onsuccess = () => {
        const res = req.result as CachedMp4RenderRecord | undefined;
        if (res && res.blob instanceof Blob && res.blob.size > 0) {
          resolve(res);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

export async function saveCachedMp4Render(
  record: Omit<CachedMp4RenderRecord, 'savedAt' | 'sizeBytes'>,
): Promise<void> {
  if (!record.hash || !(record.blob instanceof Blob) || record.blob.size === 0) return;
  try {
    const db = await openMp4CacheDb();
    const fullRecord: CachedMp4RenderRecord = {
      ...record,
      sizeBytes: record.blob.size,
      savedAt: Date.now(),
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(fullRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    // Lightweight LRU pruning so mobile IndexedDB quota stays healthy
    const allRecords = await new Promise<Array<{ hash: string; savedAt: number }>>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          const rows = ((req.result as CachedMp4RenderRecord[]) || []).map((r) => ({
            hash: r.hash,
            savedAt: r.savedAt || 0,
          }));
          resolve(rows);
        };
        req.onerror = () => reject(req.error);
      },
    );

    if (allRecords.length > MAX_CACHED_VIDEOS) {
      const stale = allRecords
        .sort((a, b) => b.savedAt - a.savedAt)
        .slice(MAX_CACHED_VIDEOS);
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const item of stale) {
          store.delete(item.hash);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }

    db.close();
  } catch {
    // Graceful no-op if browser blocks storage or quota is full
  }
}
