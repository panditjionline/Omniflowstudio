import { BgmMode } from './proceduralAudioEngine';

export interface PersistedCustomBgmRecord {
  id: 'active_custom_bgm';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  savedAt: string;
}

const DB_NAME = 'omniflow_custom_bgm_db_v1';
const DB_VERSION = 1;
const STORE_NAME = 'custom_bgm_tracks';
const ACTIVE_KEY = 'active_custom_bgm' as const;
const STORAGE_BGM_MODE_KEY = 'omniflow_mp4_bgm_mode_v1';

const VALID_BGM_MODES = new Set<BgmMode>([
  'none',
  'auto_match',
  'vedic_tanpura',
  'tech_cyber',
  'cinematic_rise',
  'corporate_news',
  'mystery_suspense',
  'upload_bgm',
]);

function openCustomBgmDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open custom BGM IndexedDB'));
  });
}

/**
 * Persists a user-uploaded custom MP3/WAV BGM Blob inside IndexedDB so it stays
 * available across browser reloads and sessions without requiring re-upload.
 */
export async function savePersistedCustomBgm(
  blob: Blob,
  fileName: string,
): Promise<PersistedCustomBgmRecord> {
  const record: PersistedCustomBgmRecord = {
    id: ACTIVE_KEY,
    fileName: fileName || 'custom-bgm.mp3',
    mimeType: blob.type || 'audio/mpeg',
    sizeBytes: blob.size,
    blob,
    savedAt: new Date().toISOString(),
  };

  try {
    const db = await openCustomBgmDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to persist custom BGM'));
    });
    db.close();
  } catch {
    // Gracefully fall back to in-memory session state if IndexedDB quota is full
  }

  return record;
}

/**
 * Loads the persisted custom MP3/WAV BGM track from IndexedDB, if present.
 */
export async function loadPersistedCustomBgm(): Promise<PersistedCustomBgmRecord | null> {
  try {
    const db = await openCustomBgmDb();
    const record = await new Promise<PersistedCustomBgmRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
      req.onsuccess = () => {
        const res = req.result as PersistedCustomBgmRecord | undefined;
        if (res && res.blob instanceof Blob && res.blob.size > 0) {
          resolve(res);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => reject(req.error || new Error('Failed to read custom BGM'));
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

/**
 * Deletes the persisted custom BGM track from IndexedDB.
 */
export async function clearPersistedCustomBgm(): Promise<void> {
  try {
    const db = await openCustomBgmDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to clear custom BGM'));
    });
    db.close();
  } catch {
    // ignore
  }
}

export function savePersistedBgmMode(mode: BgmMode): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_BGM_MODE_KEY, mode);
    }
  } catch {
    // ignore
  }
}

export function loadPersistedBgmMode(): BgmMode | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(STORAGE_BGM_MODE_KEY);
    if (raw && VALID_BGM_MODES.has(raw as BgmMode)) {
      return raw as BgmMode;
    }
    return null;
  } catch {
    return null;
  }
}
