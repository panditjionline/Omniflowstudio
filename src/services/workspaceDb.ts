import { VirtualFile } from '../types/studio';

const WORKSPACE_DB_NAME = 'omniflow_workspace_db_v1';
const WORKSPACE_DB_VERSION = 1;
const STORE_NAME = 'workspace_snapshot';
const SNAPSHOT_KEY = 'active_files';

function openWorkspaceDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(WORKSPACE_DB_NAME, WORKSPACE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open workspace IndexedDB'));
  });
}

export async function saveWorkspaceFilesToDb(files: VirtualFile[]): Promise<void> {
  try {
    const db = await openWorkspaceDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        id: SNAPSHOT_KEY,
        updatedAt: Date.now(),
        files,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Gracefully ignore IndexedDB errors (e.g. private browsing)
  }
}

export async function loadWorkspaceFilesFromDb(): Promise<VirtualFile[] | null> {
  try {
    const db = await openWorkspaceDb();
    const record = await new Promise<{ files?: VirtualFile[] } | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(SNAPSHOT_KEY);
      req.onsuccess = () => resolve(req.result as { files?: VirtualFile[] } | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (record && Array.isArray(record.files) && record.files.length > 0) {
      return record.files;
    }
    return null;
  } catch {
    return null;
  }
}
