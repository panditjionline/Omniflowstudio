import {
  PersistedReelClipRecord,
  ReelMediaClip,
  ReusableSceneTemplate,
  SavedBrandPreset,
  SavedReelProject,
  StorageUsageSummary,
} from './types';

export const QUICK_REEL_DB_NAME = 'omniflow_quick_reel_db_v1';
export const QUICK_REEL_DB_VERSION = 1;

export const STORE_PROJECTS = 'projects';
export const STORE_BRAND_PRESETS = 'brandPresets';
export const STORE_REUSABLE_SCENES = 'reusableScenes';

export const AUTO_DRAFT_PROJECT_ID = '__autosave_draft__';

export type QuickReelStoreName =
  | typeof STORE_PROJECTS
  | typeof STORE_BRAND_PRESETS
  | typeof STORE_REUSABLE_SCENES;

export interface DbActionResult<T> {
  ok: boolean;
  data: T;
  usingFallbackMemory: boolean;
  errorMessage?: string;
}

interface MemoryFallbackDb {
  projects: Map<string, SavedReelProject>;
  brandPresets: Map<string, SavedBrandPreset>;
  reusableScenes: Map<string, ReusableSceneTemplate>;
}

const memoryFallback: MemoryFallbackDb = {
  projects: new Map(),
  brandPresets: new Map(),
  reusableScenes: new Map(),
};

const BLOCKED_IDB_HINGLISH =
  'Private browsing ya browser restriction ki wajah se IndexedDB block hai — temporary session memory use ho rahi hai.';
const QUOTA_EXCEEDED_HINGLISH =
  "Browser storage full ho gayi hai! 'Clear Unused Cache' dabakar ya purane projects delete karke space khali karein.";

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name || '';
  const msg = (err as { message?: string }).message || '';
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    msg.toLowerCase().includes('quota')
  );
}

function resolveIdbFactory(customFactory?: IDBFactory | null): IDBFactory | null {
  if (customFactory !== undefined) return customFactory;
  if (typeof indexedDB !== 'undefined') return indexedDB;
  return null;
}

export function openQuickReelDb(
  customFactory?: IDBFactory | null,
): Promise<{ db: IDBDatabase | null; noticeMessage?: string }> {
  const factory = resolveIdbFactory(customFactory);
  if (!factory) {
    return Promise.resolve({ db: null, noticeMessage: BLOCKED_IDB_HINGLISH });
  }

  return new Promise((resolve) => {
    try {
      const req = factory.open(QUICK_REEL_DB_NAME, QUICK_REEL_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          const store = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_BRAND_PRESETS)) {
          const store = db.createObjectStore(STORE_BRAND_PRESETS, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_REUSABLE_SCENES)) {
          const store = db.createObjectStore(STORE_REUSABLE_SCENES, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
      };
      req.onsuccess = () => {
        resolve({ db: req.result });
      };
      req.onerror = () => {
        resolve({ db: null, noticeMessage: BLOCKED_IDB_HINGLISH });
      };
      req.onblocked = () => {
        resolve({ db: null, noticeMessage: BLOCKED_IDB_HINGLISH });
      };
    } catch {
      resolve({ db: null, noticeMessage: BLOCKED_IDB_HINGLISH });
    }
  });
}

function txGetAll<T>(
  db: IDBDatabase,
  storeName: QuickReelStoreName,
): Promise<T[]> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) || []);
      req.onerror = () => reject(req.error || new Error('IndexedDB read failed'));
    } catch (err) {
      reject(err);
    }
  });
}

function txGetById<T>(
  db: IDBDatabase,
  storeName: QuickReelStoreName,
  id: string,
): Promise<T | null> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(id);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error || new Error('IndexedDB get failed'));
    } catch (err) {
      reject(err);
    }
  });
}

function txPut<T>(
  db: IDBDatabase,
  storeName: QuickReelStoreName,
  value: T,
): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.put(value);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error || new Error('IndexedDB write failed'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
    } catch (err) {
      reject(err);
    }
  });
}

function txDelete(
  db: IDBDatabase,
  storeName: QuickReelStoreName,
  id: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error || new Error('IndexedDB delete failed'));
    } catch (err) {
      reject(err);
    }
  });
}

export function sanitizeClipsForPersistence(
  clips: ReelMediaClip[],
  options: { keepJsonThumbnails?: boolean } = {},
): PersistedReelClipRecord[] {
  return clips.map((clip) => ({
    id: clip.id,
    name: clip.name,
    kind: clip.kind,
    mimeType: clip.mimeType,
    nativeDurationSec: clip.nativeDurationSec,
    durationSec: clip.durationSec,
    framingMode: clip.framingMode,
    motionPreset: clip.motionPreset,
    transitionToNext: clip.transitionToNext,
    caption: clip.caption,
    cardTitle: clip.cardTitle,
    cardSubtitle: clip.cardSubtitle,
    jsonScene: clip.jsonScene
      ? {
          ...clip.jsonScene,
          thumbnailDataUrl: options.keepJsonThumbnails
            ? clip.jsonScene.thumbnailDataUrl
            : undefined,
        }
      : undefined,
  }));
}

export function countRecoverablePersistedClips(records: PersistedReelClipRecord[]): {
  recoverableCount: number;
  sessionOnlyCount: number;
  droppedClipNames: string[];
} {
  let recoverableCount = 0;
  const droppedClipNames: string[] = [];

  for (const rec of records) {
    const isRecoverable =
      rec.kind === 'intro_card' ||
      rec.kind === 'outro_card' ||
      (rec.kind === 'json_scene' && Boolean(rec.jsonScene)) ||
      ((rec.kind === 'image' || rec.kind === 'video') && Boolean(rec.mediaDataUrl));

    if (isRecoverable) {
      recoverableCount += 1;
    } else {
      droppedClipNames.push(rec.name);
    }
  }

  return {
    recoverableCount,
    sessionOnlyCount: droppedClipNames.length,
    droppedClipNames,
  };
}

export function summarizeRestoredProjectAssets(params: {
  persistedClips: PersistedReelClipRecord[];
  restoredCount: number;
  voiceoverName?: string;
  bgmName?: string;
}): {
  droppedClipNames: string[];
  missingAudioNames: string[];
  noticeSuffix: string;
} {
  const { recoverableCount, droppedClipNames } = countRecoverablePersistedClips(
    params.persistedClips,
  );
  const missingAudioNames: string[] = [];
  if (params.voiceoverName?.trim()) {
    missingAudioNames.push(`Voiceover (${params.voiceoverName.trim()})`);
  }
  if (params.bgmName?.trim()) {
    missingAudioNames.push(`Music (${params.bgmName.trim()})`);
  }

  const parts: string[] = [];
  const droppedCount = Math.max(
    droppedClipNames.length,
    Math.max(0, recoverableCount - params.restoredCount),
  );
  if (droppedCount > 0) {
    parts.push(`${droppedCount} video/large media clip${droppedCount > 1 ? 's' : ''}`);
  }
  if (missingAudioNames.length > 0) {
    parts.push(missingAudioNames.join(' & '));
  }

  const noticeSuffix =
    parts.length > 0
      ? ` Note: ${parts.join(' aur ')} session-only the — dubara upload karein.`
      : '';

  return {
    droppedClipNames,
    missingAudioNames,
    noticeSuffix,
  };
}

export function serializeRecordApproxBytes(value: unknown): number {
  try {
    const str = JSON.stringify(value);
    if (!str) return 0;
    return typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(str).length
      : str.length * 2;
  } catch {
    return 0;
  }
}

export async function readObjectUrlAsCompactDataUrl(
  objectUrl: string,
  maxSidePx = 512,
): Promise<string | undefined> {
  if (!objectUrl) return undefined;
  if (objectUrl.startsWith('data:')) return objectUrl;

  try {
    const res = await fetch(objectUrl);
    const blob = await res.blob();
    if (typeof document !== 'undefined' && blob.type.startsWith('image/')) {
      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        const url = URL.createObjectURL(blob);
        el.onload = () => {
          URL.revokeObjectURL(url);
          resolve(el);
        };
        el.onerror = () => {
          URL.revokeObjectURL(url);
          resolve(null);
        };
        el.src = url;
      });
      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        const scale = Math.min(1, maxSidePx / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          return canvas.toDataURL('image/png');
        }
      }
    }

    if (typeof FileReader !== 'undefined') {
      return await new Promise<string | undefined>((resolve) => {
        const reader = new FileReader();
        reader.onload = () =>
          resolve(typeof reader.result === 'string' ? reader.result : undefined);
        reader.onerror = () => resolve(undefined);
        reader.readAsDataURL(blob);
      });
    }
    return undefined;
  } catch {
    return undefined;
  }
}

// ---------- PROJECTS & AUTO-DRAFT RECOVERY ----------

export async function listSavedProjects(
  customFactory?: IDBFactory | null,
): Promise<DbActionResult<SavedReelProject[]>> {
  const { db, noticeMessage } = await openQuickReelDb(customFactory);
  if (!db) {
    const items = Array.from(memoryFallback.projects.values())
      .filter((p) => p.id !== AUTO_DRAFT_PROJECT_ID && !p.isAutoDraft)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return { ok: true, data: items, usingFallbackMemory: true, errorMessage: noticeMessage };
  }

  try {
    const all = await txGetAll<SavedReelProject>(db, STORE_PROJECTS);
    db.close();
    const projects = all
      .filter((p) => p.id !== AUTO_DRAFT_PROJECT_ID && !p.isAutoDraft)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return { ok: true, data: projects, usingFallbackMemory: false };
  } catch {
    db.close();
    return {
      ok: false,
      data: [],
      usingFallbackMemory: true,
      errorMessage: BLOCKED_IDB_HINGLISH,
    };
  }
}

export async function saveReelProject(
  project: SavedReelProject,
  customFactory?: IDBFactory | null,
): Promise<DbActionResult<SavedReelProject>> {
  const normalized: SavedReelProject = {
    ...project,
    isAutoDraft: project.id === AUTO_DRAFT_PROJECT_ID ? true : Boolean(project.isAutoDraft),
    updatedAt: project.updatedAt || Date.now(),
    clips: project.clips.map((c) => ({
      ...c,
      jsonScene: c.jsonScene
        ? { ...c.jsonScene, thumbnailDataUrl: undefined }
        : undefined,
    })),
  };

  const { db, noticeMessage } = await openQuickReelDb(customFactory);
  if (!db) {
    memoryFallback.projects.set(normalized.id, normalized);
    return { ok: true, data: normalized, usingFallbackMemory: true, errorMessage: noticeMessage };
  }

  try {
    await txPut(db, STORE_PROJECTS, normalized);
    db.close();
    return { ok: true, data: normalized, usingFallbackMemory: false };
  } catch (err) {
    db.close();
    if (isQuotaError(err)) {
      return {
        ok: false,
        data: normalized,
        usingFallbackMemory: false,
        errorMessage: QUOTA_EXCEEDED_HINGLISH,
      };
    }
    memoryFallback.projects.set(normalized.id, normalized);
    return {
      ok: false,
      data: normalized,
      usingFallbackMemory: true,
      errorMessage: BLOCKED_IDB_HINGLISH,
    };
  }
}

export async function duplicateSavedProject(
  sourceId: string,
  customFactory?: IDBFactory | null,
): Promise<DbActionResult<SavedReelProject | null>> {
  const { db, noticeMessage } = await openQuickReelDb(customFactory);
  let source: SavedReelProject | null = null;
  if (!db) {
    source = memoryFallback.projects.get(sourceId) ?? null;
  } else {
    try {
      source = await txGetById<SavedReelProject>(db, STORE_PROJECTS, sourceId);
    } finally {
      db.close();
    }
  }

  if (!source) {
    return {
      ok: false,
      data: null,
      usingFallbackMemory: !db,
      errorMessage: noticeMessage || 'Project not found.',
    };
  }

  const now = Date.now();
  const copy: SavedReelProject = {
    ...source,
    id: `qproj_${now}_${Math.random().toString(36).slice(2, 6)}`,
    title: `${source.title} (Copy)`,
    isAutoDraft: false,
    createdAt: now,
    updatedAt: now,
  };
  return saveReelProject(copy, customFactory);
}

export async function deleteSavedProject(
  id: string,
  customFactory?: IDBFactory | null,
): Promise<DbActionResult<boolean>> {
  const { db, noticeMessage } = await openQuickReelDb(customFactory);
  if (!db) {
    memoryFallback.projects.delete(id);
    return { ok: true, data: true, usingFallbackMemory: true, errorMessage: noticeMessage };
  }
  try {
    await txDelete(db, STORE_PROJECTS, id);
    db.close();
    return { ok: true, data: true, usingFallbackMemory: false };
  } catch {
    db.close();
    return { ok: false, data: false, usingFallbackMemory: true, errorMessage: BLOCKED_IDB_HINGLISH };
  }
}

export async function saveAutoDraftSnapshot(
  project: Omit<SavedReelProject, 'id' | 'title' | 'isAutoDraft'>,
  customFactory?: IDBFactory | null,
): Promise<DbActionResult<SavedReelProject>> {
  const draftRecord: SavedReelProject = {
    ...project,
    id: AUTO_DRAFT_PROJECT_ID,
    title: 'Auto-Saved Draft',
    isAutoDraft: true,
    updatedAt: Date.now(),
  };
  return saveReelProject(draftRecord, customFactory);
}

export async function loadAutoDraftSnapshot(
  customFactory?: IDBFactory | null,
): Promise<DbActionResult<SavedReelProject | null>> {
  const { db, noticeMessage } = await openQuickReelDb(customFactory);
  if (!db) {
    const found = memoryFallback.projects.get(AUTO_DRAFT_PROJECT_ID) ?? null;
    return { ok: true, data: found, usingFallbackMemory: true, errorMessage: noticeMessage };
  }

  try {
    const found = await txGetById<SavedReelProject>(
      db,
      STORE_PROJECTS,
      AUTO_DRAFT_PROJECT_ID,
    );
    db.close();
    return { ok: true, data: found, usingFallbackMemory: false };
  } catch {
    db.close();
    return { ok: false, data: null, usingFallbackMemory: true, errorMessage: BLOCKED_IDB_HINGLISH };
  }
}

export async function clearAutoDraftSnapshot(
  customFactory?: IDBFactory | null,
): Promise<DbActionResult<boolean>> {
  return deleteSavedProject(AUTO_DRAFT_PROJECT_ID, customFactory);
}

// ---------- BRAND PRESETS ----------

export async function listBrandPresets(
  customFactory?: IDBFactory | null,
): Promise<DbActionResult<SavedBrandPreset[]>> {
  const { db, noticeMessage } = await openQuickReelDb(customFactory);
  if (!db) {
    const list = Array.from(memoryFallback.brandPresets.values()).sort(
      (a, b) => b.updatedAt - a.updatedAt,
    );
    return { ok: true, data: list, usingFallbackMemory: true, errorMessage: noticeMessage };
  }
  try {
    const list = (await txGetAll<SavedBrandPreset>(db, STORE_BRAND_PRESETS)).sort(
      (a, b) => b.updatedAt - a.updatedAt,
    );
    db.close();
    return { ok: true, data: list, usingFallbackMemory: false };
  } catch {
    db.close();
    return { ok: false, data: [], usingFallbackMemory: true, errorMessage: BLOCKED_IDB_HINGLISH };
  }
}

export async function saveBrandPreset(
  preset: SavedBrandPreset,
  customFactory?: IDBFactory | null,
): Promise<DbActionResult<SavedBrandPreset>> {
  const normalized: SavedBrandPreset = {
    ...preset,
    name: preset.name.trim() || 'My Brand Kit',
    updatedAt: Date.now(),
  };

  const { db, noticeMessage } = await openQuickReelDb(customFactory);
  if (!db) {
    memoryFallback.brandPresets.set(normalized.id, normalized);
    return { ok: true, data: normalized, usingFallbackMemory: true, errorMessage: noticeMessage };
  }
  try {
    await txPut(db, STORE_BRAND_PRESETS, normalized);
    db.close();
    return { ok: true, data: normalized, usingFallbackMemory: false };
  } catch (err) {
    db.close();
    if (isQuotaError(err)) {
      return {
        ok: false,
        data: normalized,
        usingFallbackMemory: false,
        errorMessage: QUOTA_EXCEEDED_HINGLISH,
      };
    }
    memoryFallback.brandPresets.set(normalized.id, normalized);
    return {
      ok: false,
      data: normalized,
      usingFallbackMemory: true,
      errorMessage: BLOCKED_IDB_HINGLISH,
    };
  }
}

export async function renameBrandPreset(
  id: string,
  nextName: string,
  customFactory?: IDBFactory | null,
): Promise<DbActionResult<SavedBrandPreset | null>> {
  const cleanName = nextName.trim();
  if (!cleanName) {
    return {
      ok: false,
      data: null,
      usingFallbackMemory: false,
      errorMessage: 'Preset name empty nahi ho sakta.',
    };
  }

  const { db, noticeMessage } = await openQuickReelDb(customFactory);
  let existing: SavedBrandPreset | null = null;
  if (!db) {
    existing = memoryFallback.brandPresets.get(id) ?? null;
  } else {
    try {
      existing = await txGetById<SavedBrandPreset>(db, STORE_BRAND_PRESETS, id);
    } finally {
      db.close();
    }
  }
  if (!existing) {
    return {
      ok: false,
      data: null,
      usingFallbackMemory: !db,
      errorMessage: noticeMessage || 'Brand preset not found.',
    };
  }

  return saveBrandPreset(
    {
      ...existing,
      name: cleanName,
      updatedAt: Date.now(),
    },
    customFactory,
  );
}

export async function deleteBrandPreset(
  id: string,
  customFactory?: IDBFactory | null,
): Promise<DbActionResult<boolean>> {
  const { db, noticeMessage } = await openQuickReelDb(customFactory);
  if (!db) {
    memoryFallback.brandPresets.delete(id);
    return { ok: true, data: true, usingFallbackMemory: true, errorMessage: noticeMessage };
  }
  try {
    await txDelete(db, STORE_BRAND_PRESETS, id);
    db.close();
    return { ok: true, data: true, usingFallbackMemory: false };
  } catch {
    db.close();
    return { ok: false, data: false, usingFallbackMemory: true, errorMessage: BLOCKED_IDB_HINGLISH };
  }
}

// ---------- REUSABLE SCENES LIBRARY ----------

export async function listReusableScenes(
  customFactory?: IDBFactory | null,
): Promise<DbActionResult<ReusableSceneTemplate[]>> {
  const { db, noticeMessage } = await openQuickReelDb(customFactory);
  if (!db) {
    const list = Array.from(memoryFallback.reusableScenes.values()).sort(
      (a, b) => b.updatedAt - a.updatedAt,
    );
    return { ok: true, data: list, usingFallbackMemory: true, errorMessage: noticeMessage };
  }
  try {
    const list = (await txGetAll<ReusableSceneTemplate>(db, STORE_REUSABLE_SCENES)).sort(
      (a, b) => b.updatedAt - a.updatedAt,
    );
    db.close();
    return { ok: true, data: list, usingFallbackMemory: false };
  } catch {
    db.close();
    return { ok: false, data: [], usingFallbackMemory: true, errorMessage: BLOCKED_IDB_HINGLISH };
  }
}

export async function saveReusableScene(
  template: ReusableSceneTemplate,
  customFactory?: IDBFactory | null,
): Promise<DbActionResult<ReusableSceneTemplate>> {
  const normalized: ReusableSceneTemplate = {
    ...template,
    name: template.name.trim() || 'Saved Scene Template',
    updatedAt: Date.now(),
    clipTemplate: {
      ...template.clipTemplate,
      jsonScene: template.clipTemplate.jsonScene
        ? { ...template.clipTemplate.jsonScene, thumbnailDataUrl: undefined }
        : undefined,
    },
  };

  const { db, noticeMessage } = await openQuickReelDb(customFactory);
  if (!db) {
    memoryFallback.reusableScenes.set(normalized.id, normalized);
    return { ok: true, data: normalized, usingFallbackMemory: true, errorMessage: noticeMessage };
  }
  try {
    await txPut(db, STORE_REUSABLE_SCENES, normalized);
    db.close();
    return { ok: true, data: normalized, usingFallbackMemory: false };
  } catch (err) {
    db.close();
    if (isQuotaError(err)) {
      return {
        ok: false,
        data: normalized,
        usingFallbackMemory: false,
        errorMessage: QUOTA_EXCEEDED_HINGLISH,
      };
    }
    memoryFallback.reusableScenes.set(normalized.id, normalized);
    return {
      ok: false,
      data: normalized,
      usingFallbackMemory: true,
      errorMessage: BLOCKED_IDB_HINGLISH,
    };
  }
}

export async function deleteReusableScene(
  id: string,
  customFactory?: IDBFactory | null,
): Promise<DbActionResult<boolean>> {
  const { db, noticeMessage } = await openQuickReelDb(customFactory);
  if (!db) {
    memoryFallback.reusableScenes.delete(id);
    return { ok: true, data: true, usingFallbackMemory: true, errorMessage: noticeMessage };
  }
  try {
    await txDelete(db, STORE_REUSABLE_SCENES, id);
    db.close();
    return { ok: true, data: true, usingFallbackMemory: false };
  } catch {
    db.close();
    return { ok: false, data: false, usingFallbackMemory: true, errorMessage: BLOCKED_IDB_HINGLISH };
  }
}

// ---------- STORAGE ESTIMATE & CACHE CLEANUP ----------

export async function estimateQuickReelLibraryStorage(
  customFactory?: IDBFactory | null,
): Promise<StorageUsageSummary> {
  const { db, noticeMessage } = await openQuickReelDb(customFactory);
  if (!db) {
    const projects = Array.from(memoryFallback.projects.values());
    const brands = Array.from(memoryFallback.brandPresets.values());
    const scenes = Array.from(memoryFallback.reusableScenes.values());
    const estimatedBytes =
      serializeRecordApproxBytes(projects) +
      serializeRecordApproxBytes(brands) +
      serializeRecordApproxBytes(scenes);
    return {
      available: false,
      usingFallbackMemory: true,
      estimatedBytes,
      projectCount: projects.filter((p) => p.id !== AUTO_DRAFT_PROJECT_ID && !p.isAutoDraft).length,
      brandPresetCount: brands.length,
      reusableSceneCount: scenes.length,
      noticeMessage,
    };
  }

  try {
    const [projects, brands, scenes] = await Promise.all([
      txGetAll<SavedReelProject>(db, STORE_PROJECTS),
      txGetAll<SavedBrandPreset>(db, STORE_BRAND_PRESETS),
      txGetAll<ReusableSceneTemplate>(db, STORE_REUSABLE_SCENES),
    ]);
    db.close();

    const estimatedBytes =
      serializeRecordApproxBytes(projects) +
      serializeRecordApproxBytes(brands) +
      serializeRecordApproxBytes(scenes);

    return {
      available: true,
      usingFallbackMemory: false,
      estimatedBytes,
      projectCount: projects.filter((p) => p.id !== AUTO_DRAFT_PROJECT_ID && !p.isAutoDraft).length,
      brandPresetCount: brands.length,
      reusableSceneCount: scenes.length,
    };
  } catch {
    db.close();
    return {
      available: false,
      usingFallbackMemory: true,
      estimatedBytes: 0,
      projectCount: 0,
      brandPresetCount: 0,
      reusableSceneCount: 0,
      noticeMessage: BLOCKED_IDB_HINGLISH,
    };
  }
}

export async function clearUnusedLibraryCache(
  customFactory?: IDBFactory | null,
): Promise<{ freedBytes: number; summary: StorageUsageSummary }> {
  const before = await estimateQuickReelLibraryStorage(customFactory);
  const { db } = await openQuickReelDb(customFactory);

  const compactProject = (p: SavedReelProject): SavedReelProject => ({
    ...p,
    clips: p.clips.map((c) => ({
      ...c,
      jsonScene: c.jsonScene
        ? { ...c.jsonScene, thumbnailDataUrl: undefined }
        : undefined,
    })),
  });

  const compactScene = (s: ReusableSceneTemplate): ReusableSceneTemplate => ({
    ...s,
    clipTemplate: {
      ...s.clipTemplate,
      jsonScene: s.clipTemplate.jsonScene
        ? { ...s.clipTemplate.jsonScene, thumbnailDataUrl: undefined }
        : undefined,
    },
  });

  if (!db) {
    for (const [id, p] of memoryFallback.projects.entries()) {
      if (id === AUTO_DRAFT_PROJECT_ID) {
        memoryFallback.projects.delete(id);
      } else {
        memoryFallback.projects.set(id, compactProject(p));
      }
    }
    for (const [id, s] of memoryFallback.reusableScenes.entries()) {
      memoryFallback.reusableScenes.set(id, compactScene(s));
    }
  } else {
    try {
      const [projects, scenes] = await Promise.all([
        txGetAll<SavedReelProject>(db, STORE_PROJECTS),
        txGetAll<ReusableSceneTemplate>(db, STORE_REUSABLE_SCENES),
      ]);
      for (const proj of projects) {
        if (proj.id === AUTO_DRAFT_PROJECT_ID) {
          await txDelete(db, STORE_PROJECTS, proj.id);
        } else {
          await txPut(db, STORE_PROJECTS, compactProject(proj));
        }
      }
      for (const scene of scenes) {
        await txPut(db, STORE_REUSABLE_SCENES, compactScene(scene));
      }
    } finally {
      db.close();
    }
  }

  const after = await estimateQuickReelLibraryStorage(customFactory);
  return {
    freedBytes: Math.max(0, before.estimatedBytes - after.estimatedBytes),
    summary: after,
  };
}

export function formatStorageBytesLabel(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe === 0) return '0 KB';
  if (safe < 1024 * 100) {
    return `${Math.max(1, Math.round(safe / 1024))} KB`;
  }
  return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
}

export function resetMemoryFallbackForTests(): void {
  memoryFallback.projects.clear();
  memoryFallback.brandPresets.clear();
  memoryFallback.reusableScenes.clear();
}
