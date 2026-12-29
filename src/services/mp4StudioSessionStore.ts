/**
 * MP4 Studio Page-Refresh Session Persistence & Last-5-Projects History Store
 *
 * - Active workspace settings & storyboard JSON: debounced 300ms into localStorage
 *   (`omniflow_mp4_studio_active_session_v1`) for instant zero-flicker restore on refresh.
 * - Active session audio Blobs (per-shot TTS blobs keyed by `sessionId + shotIndex + textHash`
 *   + merged master voiceover + uploaded voiceover + last rendered MP4): stored in IndexedDB
 *   (`mp4StudioSessionStore`).
 * - Last 5 created / rendered video projects: stored in IndexedDB (`mp4StudioHistoryStore`)
 *   with automatic pruning to MAX_HISTORY_PROJECTS = 5 so mobile Chrome stays lightweight.
 */

import { CreatorBrandProfile } from '../data/creatorPresets';
import {
  BgmMode,
  BrowserExportFps,
  BrowserExportResolution,
  BrowserMotionThemeId,
} from './browserNativeMp4Engine';
import { CinemaVisualStyleMode } from './cinemaMixEngine';
import { StoryboardLengthMode } from './llmClient';
import { RenderAspectRatio, RenderAudioPrefs } from './mp4DirectorService';

export const ACTIVE_SESSION_STORAGE_KEY = 'omniflow_mp4_studio_active_session_v1';
export const MP4_STUDIO_HISTORY_CHANGED_EVENT = 'omniflow:mp4-studio-history-changed';

const SESSION_DB_NAME = 'mp4StudioSessionStore';
const SESSION_AUDIO_STORE = 'session_audio_blobs';

const HISTORY_DB_NAME = 'mp4StudioHistoryStore';
const HISTORY_PROJECTS_STORE = 'projects';
export const MAX_HISTORY_PROJECTS = 5;

export interface PersistedAudioClipMeta {
  source: 'gemini_voice' | 'elevenlabs' | 'upload_audio';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  label: string;
  voiceName?: string;
  modelId?: string;
  shotAudioDurationsSec?: number[];
  signature?: string;
}

export interface PersistedRenderedMp4Meta {
  width: number;
  height: number;
  fps: BrowserExportFps;
  durationSec: number;
  extension: 'mp4' | 'webm';
  mimeType: string;
  sizeBytes: number;
  videoCodecUsed?: string;
  audioCodecUsed?: 'aac' | 'opus' | 'none';
  audioSourceLabel?: string;
}

export interface ActiveMp4WorkspaceSnapshot {
  sessionId: string;
  updatedAt: number;
  topicInput: string;
  coverBadgeTitle?: string;
  scriptLength: StoryboardLengthMode;
  aspectRatio: RenderAspectRatio;
  resolution: BrowserExportResolution;
  fps: BrowserExportFps;
  visualStyleMode: CinemaVisualStyleMode;
  enable3dCharacter?: boolean;
  motionTheme: BrowserMotionThemeId;
  brand: CreatorBrandProfile;
  bgmMode: BgmMode;
  smartAutoSelectBgm: boolean;
  selectedLibraryTrackId: string | null;
  enableAutoSfx: boolean;
  enableOutro: boolean;
  enableLowerThird: boolean;
  tickerText: string;
  audioPrefs: Omit<RenderAudioPrefs, 'elevenLabsApiKey'>;
  storyboardJson: string;
  elevenLabsSsmlScript: string;
  lastSyncedAudioDurSec: number | null;
  generatedAudioMeta?: PersistedAudioClipMeta | null;
  uploadedAudioMeta?: PersistedAudioClipMeta | null;
  renderedMp4Meta?: PersistedRenderedMp4Meta | null;
  lockedMasterBlueprintMeta?: {
    presetName: string;
    shotCount: number;
    lockedTopic: string;
  } | null;
  aspectRatioLocked?: boolean;
  rich2dSceneEngineEnabled?: boolean;
}

export interface SessionAudioBlobRecord {
  key: string; // e.g. `${sessionId}::master_generated` or `${sessionId}::shot::${shotIndex}::${textHash}`
  sessionId: string;
  kind: 'shot_tts' | 'master_generated' | 'master_uploaded' | 'rendered_mp4';
  shotIndex?: number;
  textHash?: string;
  blob: Blob;
  mimeType: string;
  updatedAt: number;
}

export interface ShotAudioBlobEntry {
  shotIndex: number;
  textHash: string;
  blob: Blob;
}

export interface Mp4StudioHistoryProject {
  id: string; // sessionId
  createdAt: number;
  updatedAt: number;
  coverTitle: string;
  topicInput: string;
  brandName: string;
  resolution: BrowserExportResolution;
  fps: BrowserExportFps;
  aspectRatio: RenderAspectRatio;
  visualStyleMode: CinemaVisualStyleMode;
  motionTheme: BrowserMotionThemeId;
  bgmMode: BgmMode;
  voiceLabel: string;
  sceneCount: number;
  durationSec: number;
  workspaceSnapshot: ActiveMp4WorkspaceSnapshot;
  thumbnailBlob?: Blob | null;
  generatedMasterAudioBlob?: Blob | null;
  generatedShotAudioBlobs?: ShotAudioBlobEntry[];
  uploadedMasterAudioBlob?: Blob | null;
  renderedMp4Blob?: Blob | null;
  renderedMp4Meta?: PersistedRenderedMp4Meta | null;
}

export function createNewMp4SessionId(): string {
  return `mp4sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function computeShotTextHash(text: string): string {
  const norm = (text || '').replace(/\s+/g, ' ').trim();
  let h = 2166136261;
  for (let i = 0; i < norm.length; i++) {
    h ^= norm.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `sh_${(h >>> 0).toString(36)}_${norm.length}`;
}

export function isLegacyBlockedSceneImageUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:image/') ||
    /style[-_]?sheet|reference[-_]?sheet|brand[-_]?sheet|pollinations\.ai|oaidalle|replicate\.delivery|fal\.media/i.test(
      trimmed,
    )
  );
}

/**
 * Strips temporary `blob:` URLs, external AI image URLs, and any legacy `data:image/` or
 * `style-sheet.png` reference diagrams from storyboard JSON so saved sessions & restored
 * history projects always render cleanly with native 3D visuals.
 */
export function sanitizeStoryboardJsonForPersistence(rawJson: string): string {
  try {
    const parsed = JSON.parse(rawJson);
    if (parsed && typeof parsed === 'object') {
      const nextRoot = { ...(parsed as Record<string, unknown>) };
      if (isLegacyBlockedSceneImageUrl(nextRoot.backgroundImageUrl)) {
        delete nextRoot.backgroundImageUrl;
      }
      if (isLegacyBlockedSceneImageUrl(nextRoot.styleSheetUrl)) {
        delete nextRoot.styleSheetUrl;
      }
      if (Array.isArray(nextRoot.scenes)) {
        const totalSc = nextRoot.scenes.length;
        nextRoot.scenes = nextRoot.scenes.map((sc: Record<string, unknown>, scIdx: number) => {
          if (!sc || typeof sc !== 'object') return sc;
          const next = { ...sc };
          if (isLegacyBlockedSceneImageUrl(next.imageUrl)) {
            delete next.imageUrl;
          }
          if (isLegacyBlockedSceneImageUrl(next.backgroundImageUrl)) {
            delete next.backgroundImageUrl;
          }
          if (next.useAiImage) {
            delete next.useAiImage;
          }
          if (typeof next.videoUrl === 'string' && next.videoUrl.startsWith('blob:')) {
            delete next.videoUrl;
          }
          if (next.customAnim && typeof next.customAnim === 'object') {
            const anim = { ...(next.customAnim as Record<string, unknown>) };
            if (
              typeof anim.svgOverlayDataUrl === 'string' &&
              (/^data:image\/(png|jpeg|jpg|webp)/i.test(anim.svgOverlayDataUrl) ||
                /style[-_]?sheet|reference[-_]?sheet/i.test(anim.svgOverlayDataUrl))
            ) {
              delete anim.svgOverlayDataUrl;
            }
            next.customAnim = anim;
          }
          // Clean legacy dangling outro punctuation ("— पर!", "पर जाकर") in saved final CTA shot
          const isFinalCta = (scIdx === totalSc - 1 && totalSc >= 2) || next.scene_type === 'cta_seal';
          if (isFinalCta) {
            const hasDanglingOutro = (val: unknown): boolean =>
              typeof val === 'string' &&
              (/(?:[—–\-|:,]\s*पर\b|\bपर\s*[!।.?]*$|\bपर\s*जाकर|\bपर\s*जाएं|\bपर\s*जाएँ|[—–\-|:]\s*[!।.?]*$)/i.test(
                val,
              ) ||
                /(?:https?:\/\/|www\.|\.(?:online|com|in|org|net)\b)/i.test(val));
            if (hasDanglingOutro(next.narration)) {
              next.narration = 'सटीक कुंडली विश्लेषण के लिए आज ही जुड़ें!';
            }
            if (hasDanglingOutro(next.elevenlabs_script)) {
              next.elevenlabs_script =
                '<break time="0.5s" /> सटीक कुंडली विश्लेषण के लिए आज ही जुड़ें!';
            }
            if (hasDanglingOutro(next.caption)) {
              next.caption = 'सटीक कुंडली विश्लेषण के लिए आज ही जुड़ें!';
            }
          }
          return next;
        });
        return JSON.stringify(nextRoot);
      }
    }
  } catch {
    // keep raw string if user is mid-edit in JSON editor
  }
  return rawJson;
}

function sanitizeHistoryProject(project: Mp4StudioHistoryProject): Mp4StudioHistoryProject {
  if (!project || !project.workspaceSnapshot) return project;
  const cleanedSnap = { ...(project.workspaceSnapshot as unknown as Record<string, unknown>) };
  delete cleanedSnap.isRendering;
  delete cleanedSnap.isSynthesizing;
  delete cleanedSnap.downloadTriggered;
  delete cleanedSnap.exportProgress;
  if (isLegacyBlockedSceneImageUrl(cleanedSnap.backgroundImageUrl)) {
    delete cleanedSnap.backgroundImageUrl;
  }
  return {
    ...project,
    workspaceSnapshot: {
      ...(cleanedSnap as unknown as ActiveMp4WorkspaceSnapshot),
      storyboardJson: sanitizeStoryboardJsonForPersistence(
        project.workspaceSnapshot.storyboardJson || '',
      ),
    },
  };
}

const AUTOSAVE_WORKSPACE_KEY = 'active_workspace_snapshot';
const LOCAL_STORAGE_SAFE_SNAPSHOT_CHARS = 3_500_000; // ~3.5 MB UTF-16 budget before spilling to IndexedDB

interface IdbFallbackPointer {
  __idbFallback: true;
  sessionId: string;
  updatedAt: number;
}

function isIdbFallbackPointer(val: unknown): val is IdbFallbackPointer {
  return Boolean(
    val &&
      typeof val === 'object' &&
      (val as Record<string, unknown>).__idbFallback === true &&
      typeof (val as Record<string, unknown>).sessionId === 'string',
  );
}

export function loadActiveMp4WorkspaceSnapshot(): ActiveMp4WorkspaceSnapshot | null {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (isIdbFallbackPointer(parsed)) {
      // Oversized inline JSON snapshot lives in IndexedDB; hydrated via loadActiveMp4WorkspaceSnapshotAsync()
      return null;
    }
    if (!parsed || typeof parsed.sessionId !== 'string' || typeof parsed.storyboardJson !== 'string') {
      return null;
    }
    // Never restore transient export/render/download flags across page reloads or tab switches
    delete parsed.isRendering;
    delete parsed.isSynthesizing;
    delete parsed.downloadTriggered;
    delete parsed.exportProgress;
    return {
      ...(parsed as unknown as ActiveMp4WorkspaceSnapshot),
      storyboardJson: sanitizeStoryboardJsonForPersistence(parsed.storyboardJson),
    };
  } catch {
    return null;
  }
}

export async function loadActiveMp4WorkspaceSnapshotAsync(): Promise<ActiveMp4WorkspaceSnapshot | null> {
  const syncSnap = loadActiveMp4WorkspaceSnapshot();
  if (syncSnap) return syncSnap;
  try {
    const db = await openAutoSaveDb();
    const record = await new Promise<(AutoSavedProjectRecord & { snapshot?: ActiveMp4WorkspaceSnapshot }) | null>(
      (resolve, reject) => {
        const tx = db.transaction(AUTOSAVE_STORE_NAME, 'readonly');
        const req = tx.objectStore(AUTOSAVE_STORE_NAME).get(AUTOSAVE_WORKSPACE_KEY);
        req.onsuccess = () =>
          resolve((req.result as (AutoSavedProjectRecord & { snapshot?: ActiveMp4WorkspaceSnapshot }) | undefined) || null);
        req.onerror = () => reject(req.error);
      },
    );
    db.close();
    const snap = record?.snapshot;
    if (!snap || typeof snap.sessionId !== 'string' || typeof snap.storyboardJson !== 'string') {
      return null;
    }
    return {
      ...snap,
      storyboardJson: sanitizeStoryboardJsonForPersistence(snap.storyboardJson),
    };
  } catch {
    return null;
  }
}

export async function saveActiveMp4WorkspaceSnapshotToIdb(
  snapshot: ActiveMp4WorkspaceSnapshot,
): Promise<boolean> {
  try {
    const db = await openAutoSaveDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUTOSAVE_STORE_NAME, 'readwrite');
      tx.objectStore(AUTOSAVE_STORE_NAME).put({
        id: AUTOSAVE_WORKSPACE_KEY,
        sessionId: snapshot.sessionId,
        jsonText: snapshot.storyboardJson,
        savedAt: snapshot.updatedAt,
        topicInput: snapshot.topicInput,
        aspectRatio: snapshot.aspectRatio,
        fps: snapshot.fps,
        snapshot,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export function saveActiveMp4WorkspaceSnapshot(snapshot: ActiveMp4WorkspaceSnapshot): void {
  const cleaned = { ...(snapshot as unknown as Record<string, unknown>) };
  delete cleaned.isRendering;
  delete cleaned.isSynthesizing;
  delete cleaned.downloadTriggered;
  delete cleaned.exportProgress;
  const safeSnapshot: ActiveMp4WorkspaceSnapshot = {
    ...(cleaned as unknown as ActiveMp4WorkspaceSnapshot),
    storyboardJson: sanitizeStoryboardJsonForPersistence(snapshot.storyboardJson),
    updatedAt: Date.now(),
  };

  let serialized = '';
  try {
    serialized = JSON.stringify(safeSnapshot);
  } catch {
    return;
  }

  // Keep small snapshots fast in localStorage; spill large inline Base64 JSONs cleanly to IndexedDB
  if (serialized.length <= LOCAL_STORAGE_SAFE_SNAPSHOT_CHARS) {
    try {
      localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, serialized);
      // Mirror lightweight backup asynchronously so switching size thresholds never leaves stale IDB data
      return;
    } catch {
      // QuotaExceededError — fall through to IndexedDB fallback below
    }
  }

  void saveActiveMp4WorkspaceSnapshotToIdb(safeSnapshot);
  try {
    const pointer: IdbFallbackPointer = {
      __idbFallback: true,
      sessionId: safeSnapshot.sessionId,
      updatedAt: safeSnapshot.updatedAt,
    };
    localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, JSON.stringify(pointer));
  } catch {
    // ignore pointer write error if localStorage is completely full
  }
}

export function clearActiveMp4WorkspaceSnapshot(): void {
  try {
    localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
  void (async () => {
    try {
      const db = await openAutoSaveDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(AUTOSAVE_STORE_NAME, 'readwrite');
        tx.objectStore(AUTOSAVE_STORE_NAME).delete(AUTOSAVE_WORKSPACE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch {
      // ignore
    }
  })();
}

// ============================================================================
// IndexedDB Auto-Save (Phase 4 — 10s Interval Mobile-Safe JSON Backup)
// ============================================================================

const AUTOSAVE_DB_NAME = 'mp4StudioAutoSaveDb';
const AUTOSAVE_STORE_NAME = 'autosave_projects';
const AUTOSAVE_RECORD_KEY = 'active_project';

export interface AutoSavedProjectRecord {
  id: string;
  sessionId: string;
  jsonText: string;
  savedAt: number;
  topicInput?: string;
  aspectRatio?: RenderAspectRatio;
  fps?: BrowserExportFps;
}

function openAutoSaveDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(AUTOSAVE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(AUTOSAVE_STORE_NAME)) {
        db.createObjectStore(AUTOSAVE_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open mp4StudioAutoSaveDb'));
  });
}

export async function saveAutoSaveProjectJson(
  payload: Omit<AutoSavedProjectRecord, 'id' | 'savedAt'> & { savedAt?: number },
): Promise<number | null> {
  const savedAt = payload.savedAt ?? Date.now();
  try {
    const db = await openAutoSaveDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUTOSAVE_STORE_NAME, 'readwrite');
      tx.objectStore(AUTOSAVE_STORE_NAME).put({
        id: AUTOSAVE_RECORD_KEY,
        sessionId: payload.sessionId,
        jsonText: payload.jsonText,
        savedAt,
        topicInput: payload.topicInput,
        aspectRatio: payload.aspectRatio,
        fps: payload.fps,
      } satisfies AutoSavedProjectRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return savedAt;
  } catch {
    return null;
  }
}

export async function loadAutoSaveProjectJson(): Promise<AutoSavedProjectRecord | null> {
  try {
    const db = await openAutoSaveDb();
    const record = await new Promise<AutoSavedProjectRecord | null>((resolve, reject) => {
      const tx = db.transaction(AUTOSAVE_STORE_NAME, 'readonly');
      const req = tx.objectStore(AUTOSAVE_STORE_NAME).get(AUTOSAVE_RECORD_KEY);
      req.onsuccess = () => resolve((req.result as AutoSavedProjectRecord | undefined) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

// ============================================================================
// IndexedDB 1: mp4StudioSessionStore (Active Session Audio & Rendered MP4 Blobs)
// ============================================================================

function openSessionDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(SESSION_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SESSION_AUDIO_STORE)) {
        const store = db.createObjectStore(SESSION_AUDIO_STORE, { keyPath: 'key' });
        store.createIndex('sessionId', 'sessionId', { unique: false });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open mp4StudioSessionStore'));
  });
}

export async function saveSessionAudioBlob(record: SessionAudioBlobRecord): Promise<void> {
  try {
    const db = await openSessionDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SESSION_AUDIO_STORE, 'readwrite');
      tx.objectStore(SESSION_AUDIO_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // non-fatal
  }
}

export async function saveActiveSessionGeneratedAudio(params: {
  sessionId: string;
  masterBlob: Blob;
  shotBlobs?: ShotAudioBlobEntry[];
}): Promise<void> {
  const { sessionId, masterBlob, shotBlobs = [] } = params;
  const now = Date.now();
  try {
    const db = await openSessionDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SESSION_AUDIO_STORE, 'readwrite');
      const store = tx.objectStore(SESSION_AUDIO_STORE);
      store.put({
        key: `${sessionId}::master_generated`,
        sessionId,
        kind: 'master_generated',
        blob: masterBlob,
        mimeType: masterBlob.type || 'audio/wav',
        updatedAt: now,
      } satisfies SessionAudioBlobRecord);

      for (const entry of shotBlobs) {
        if (!entry.blob || entry.blob.size === 0) continue;
        store.put({
          key: `${sessionId}::shot::${entry.shotIndex}::${entry.textHash}`,
          sessionId,
          kind: 'shot_tts',
          shotIndex: entry.shotIndex,
          textHash: entry.textHash,
          blob: entry.blob,
          mimeType: entry.blob.type || 'audio/wav',
          updatedAt: now,
        } satisfies SessionAudioBlobRecord);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // non-fatal
  }
}

export async function saveActiveSessionUploadedAudio(
  sessionId: string,
  blob: Blob,
): Promise<void> {
  await saveSessionAudioBlob({
    key: `${sessionId}::master_uploaded`,
    sessionId,
    kind: 'master_uploaded',
    blob,
    mimeType: blob.type || 'audio/mpeg',
    updatedAt: Date.now(),
  });
}

export async function saveActiveSessionRenderedMp4(
  sessionId: string,
  blob: Blob,
): Promise<void> {
  await saveSessionAudioBlob({
    key: `${sessionId}::rendered_mp4`,
    sessionId,
    kind: 'rendered_mp4',
    blob,
    mimeType: blob.type || 'video/mp4',
    updatedAt: Date.now(),
  });
}

export async function loadActiveSessionBlobs(sessionId: string): Promise<{
  generatedMasterBlob: Blob | null;
  uploadedMasterBlob: Blob | null;
  renderedMp4Blob: Blob | null;
  shotBlobs: ShotAudioBlobEntry[];
}> {
  const empty = {
    generatedMasterBlob: null,
    uploadedMasterBlob: null,
    renderedMp4Blob: null,
    shotBlobs: [] as ShotAudioBlobEntry[],
  };
  if (!sessionId) return empty;
  try {
    const db = await openSessionDb();
    const records = await new Promise<SessionAudioBlobRecord[]>((resolve, reject) => {
      const tx = db.transaction(SESSION_AUDIO_STORE, 'readonly');
      const idx = tx.objectStore(SESSION_AUDIO_STORE).index('sessionId');
      const req = idx.getAll(sessionId);
      req.onsuccess = () => resolve((req.result as SessionAudioBlobRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();

    let generatedMasterBlob: Blob | null = null;
    let uploadedMasterBlob: Blob | null = null;
    let renderedMp4Blob: Blob | null = null;
    const shotBlobs: ShotAudioBlobEntry[] = [];

    for (const rec of records) {
      if (!rec.blob || rec.blob.size === 0) continue;
      if (rec.kind === 'master_generated') {
        generatedMasterBlob = rec.blob;
      } else if (rec.kind === 'master_uploaded') {
        uploadedMasterBlob = rec.blob;
      } else if (rec.kind === 'rendered_mp4') {
        renderedMp4Blob = rec.blob;
      } else if (rec.kind === 'shot_tts' && typeof rec.shotIndex === 'number' && rec.textHash) {
        shotBlobs.push({
          shotIndex: rec.shotIndex,
          textHash: rec.textHash,
          blob: rec.blob,
        });
      }
    }
    shotBlobs.sort((a, b) => a.shotIndex - b.shotIndex);
    return { generatedMasterBlob, uploadedMasterBlob, renderedMp4Blob, shotBlobs };
  } catch {
    return empty;
  }
}

export async function pruneSessionAudioBlobsExcept(keepSessionIds: Set<string>): Promise<void> {
  try {
    const db = await openSessionDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SESSION_AUDIO_STORE, 'readwrite');
      const store = tx.objectStore(SESSION_AUDIO_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const all = (req.result as SessionAudioBlobRecord[]) || [];
        for (const rec of all) {
          if (!keepSessionIds.has(rec.sessionId)) {
            store.delete(rec.key);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // non-fatal
  }
}

// ============================================================================
// IndexedDB 2: mp4StudioHistoryStore (Last 5 Video Projects + Auto-Pruning)
// ============================================================================

function openHistoryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(HISTORY_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(HISTORY_PROJECTS_STORE)) {
        const store = db.createObjectStore(HISTORY_PROJECTS_STORE, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open mp4StudioHistoryStore'));
  });
}

function notifyHistoryChanged(): void {
  try {
    window.dispatchEvent(new CustomEvent(MP4_STUDIO_HISTORY_CHANGED_EVENT));
  } catch {
    // ignore
  }
}

export async function listMp4HistoryProjects(): Promise<Mp4StudioHistoryProject[]> {
  try {
    const db = await openHistoryDb();
    const list = await new Promise<Mp4StudioHistoryProject[]>((resolve, reject) => {
      const tx = db.transaction(HISTORY_PROJECTS_STORE, 'readonly');
      const req = tx.objectStore(HISTORY_PROJECTS_STORE).getAll();
      req.onsuccess = () => resolve((req.result as Mp4StudioHistoryProject[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return list
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_HISTORY_PROJECTS)
      .map(sanitizeHistoryProject);
  } catch {
    return [];
  }
}

export async function getMp4HistoryProject(id: string): Promise<Mp4StudioHistoryProject | null> {
  if (!id) return null;
  try {
    const db = await openHistoryDb();
    const record = await new Promise<Mp4StudioHistoryProject | null>((resolve, reject) => {
      const tx = db.transaction(HISTORY_PROJECTS_STORE, 'readonly');
      const req = tx.objectStore(HISTORY_PROJECTS_STORE).get(id);
      req.onsuccess = () => resolve((req.result as Mp4StudioHistoryProject) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record ? sanitizeHistoryProject(record) : null;
  } catch {
    return null;
  }
}

/**
 * Upserts a project into `mp4StudioHistoryStore` and automatically prunes older records
 * beyond MAX_HISTORY_PROJECTS = 5 (also pruning orphaned session audio blobs).
 */
export async function upsertMp4HistoryProject(
  project: Mp4StudioHistoryProject,
  activeSessionIdToPreserve?: string,
): Promise<Mp4StudioHistoryProject[]> {
  try {
    const db = await openHistoryDb();
    const existing = await new Promise<Mp4StudioHistoryProject | null>((resolve, reject) => {
      const tx = db.transaction(HISTORY_PROJECTS_STORE, 'readonly');
      const req = tx.objectStore(HISTORY_PROJECTS_STORE).get(project.id);
      req.onsuccess = () => resolve((req.result as Mp4StudioHistoryProject) || null);
      req.onerror = () => reject(req.error);
    });

    // Preserve previously stored blobs (thumbnail / audio / rendered MP4) if not overwritten
    const merged: Mp4StudioHistoryProject = {
      ...existing,
      ...project,
      createdAt: existing?.createdAt || project.createdAt || Date.now(),
      updatedAt: project.updatedAt || Date.now(),
      workspaceSnapshot: {
        ...project.workspaceSnapshot,
        storyboardJson: sanitizeStoryboardJsonForPersistence(
          project.workspaceSnapshot.storyboardJson,
        ),
      },
      thumbnailBlob: project.thumbnailBlob ?? existing?.thumbnailBlob ?? null,
      generatedMasterAudioBlob:
        project.generatedMasterAudioBlob ?? existing?.generatedMasterAudioBlob ?? null,
      generatedShotAudioBlobs:
        project.generatedShotAudioBlobs && project.generatedShotAudioBlobs.length > 0
          ? project.generatedShotAudioBlobs
          : existing?.generatedShotAudioBlobs,
      uploadedMasterAudioBlob:
        project.uploadedMasterAudioBlob ?? existing?.uploadedMasterAudioBlob ?? null,
      renderedMp4Blob: project.renderedMp4Blob ?? existing?.renderedMp4Blob ?? null,
      renderedMp4Meta: project.renderedMp4Meta ?? existing?.renderedMp4Meta ?? null,
    };

    const keptIds = new Set<string>();
    if (activeSessionIdToPreserve) keptIds.add(activeSessionIdToPreserve);

    const remaining = await new Promise<Mp4StudioHistoryProject[]>((resolve, reject) => {
      const tx = db.transaction(HISTORY_PROJECTS_STORE, 'readwrite');
      const store = tx.objectStore(HISTORY_PROJECTS_STORE);
      store.put(merged);
      const getAllReq = store.getAll();
      let finalSorted: Mp4StudioHistoryProject[] = [];
      getAllReq.onsuccess = () => {
        const all = ((getAllReq.result as Mp4StudioHistoryProject[]) || []).sort(
          (a, b) => b.updatedAt - a.updatedAt,
        );
        finalSorted = all.slice(0, MAX_HISTORY_PROJECTS);
        for (const keep of finalSorted) keptIds.add(keep.id);
        for (let i = MAX_HISTORY_PROJECTS; i < all.length; i++) {
          store.delete(all[i].id);
        }
      };
      tx.oncomplete = () => resolve(finalSorted);
      tx.onerror = () => reject(tx.error);
    });
    db.close();

    // Auto-purge orphaned session audio blobs outside the active session + 5 retained projects
    void pruneSessionAudioBlobsExcept(keptIds);
    notifyHistoryChanged();
    return remaining;
  } catch {
    return listMp4HistoryProjects();
  }
}

export async function deleteMp4HistoryProject(
  id: string,
  activeSessionIdToPreserve?: string,
): Promise<Mp4StudioHistoryProject[]> {
  try {
    const db = await openHistoryDb();
    const remaining = await new Promise<Mp4StudioHistoryProject[]>((resolve, reject) => {
      const tx = db.transaction(HISTORY_PROJECTS_STORE, 'readwrite');
      const store = tx.objectStore(HISTORY_PROJECTS_STORE);
      store.delete(id);
      const getAllReq = store.getAll();
      let sorted: Mp4StudioHistoryProject[] = [];
      getAllReq.onsuccess = () => {
        sorted = ((getAllReq.result as Mp4StudioHistoryProject[]) || [])
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .slice(0, MAX_HISTORY_PROJECTS);
      };
      tx.oncomplete = () => resolve(sorted);
      tx.onerror = () => reject(tx.error);
    });
    db.close();

    const keptIds = new Set<string>(remaining.map((p) => p.id));
    if (activeSessionIdToPreserve) keptIds.add(activeSessionIdToPreserve);
    void pruneSessionAudioBlobsExcept(keptIds);
    notifyHistoryChanged();
    return remaining;
  } catch {
    return listMp4HistoryProjects();
  }
}
