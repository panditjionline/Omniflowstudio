import JSZip from 'jszip';
import type {
  BlueprintAssetLibrary,
  BlueprintAssetLibraryBackground,
  BlueprintCharacterSpec,
  BlueprintCustomShape,
  BlueprintPropSpec,
  BlueprintShotSpec,
} from './mp4DirectorService';

type BlueprintAssetBackgroundDef = BlueprintAssetLibraryBackground;
type BlueprintAssetCharacterDef = Partial<BlueprintCharacterSpec>;
type BlueprintAssetPropDef = Partial<BlueprintPropSpec>;
type BlueprintAssetMediaEntry = NonNullable<BlueprintAssetLibrary['media']>[string];

export type CustomAssetVaultCategory = 'characters' | 'props' | 'backgrounds';

export type CustomAssetVaultDomain = '2d' | '3d';

export type CustomAssetVaultSubCategory =
  | 'characters'
  | 'props'
  | 'backgrounds'
  | 'overlays_logos'
  | 'audio'
  | '3d_characters'
  | '3d_vehicles_creatures'
  | '3d_props_weapons'
  | '3d_environments_buildings'
  | '3d_textures';

export const VAULT_2D_SUBCATEGORIES: Array<{ id: CustomAssetVaultSubCategory; label: string }> = [
  { id: 'characters', label: 'Characters' },
  { id: 'props', label: 'Props' },
  { id: 'backgrounds', label: 'Backgrounds' },
  { id: 'overlays_logos', label: 'Overlays/Logos' },
  { id: 'audio', label: 'Audio' },
];

export const VAULT_3D_SUBCATEGORIES: Array<{ id: CustomAssetVaultSubCategory; label: string }> = [
  { id: '3d_characters', label: 'Characters' },
  { id: '3d_vehicles_creatures', label: 'Vehicles/Creatures' },
  { id: '3d_props_weapons', label: 'Props/Weapons' },
  { id: '3d_environments_buildings', label: 'Environments/Buildings' },
  { id: '3d_textures', label: 'Textures' },
];

export const VAULT_GLB_WARN_TRIS = 50_000;
export const VAULT_GLB_WARN_BYTES = 10 * 1024 * 1024;
export const VAULT_SCAN_MAX_BONES = 24;
export const VAULT_SCAN_MAX_MORPHS = 32;
export const VAULT_SCAN_MAX_NODES = 20;

export interface Glb3dScanMetadata {
  sourceKind: 'glb' | 'models3d';
  sizeMeters: [number, number, number];
  groundNormalized: boolean;
  forwardAxis: '+Z';
  triangleCount: number;
  animations: string[];
  bones: string[];
  morphTargets: string[];
  nodeNames: string[];
  byteSize: number;
  warnings: string[];
}

export interface CustomAssetVaultItem {
  compositeKey: string;
  id: string;
  category: CustomAssetVaultCategory;
  label: string;
  sourceFile: string;
  shapeCount: number;
  updatedAt: number;
  createdAt: number;
  payload:
    | BlueprintAssetCharacterDef
    | BlueprintAssetPropDef
    | BlueprintAssetBackgroundDef
    | Record<string, unknown>;
  mediaDeps?: Record<string, BlueprintAssetMediaEntry>;
  // Batch 8 optional fields (100% backward-compatible with v1 IDB records)
  vaultDomain?: CustomAssetVaultDomain;
  subCategory?: CustomAssetVaultSubCategory;
  mimeType?: string;
  byteSize?: number;
  widthPx?: number;
  heightPx?: number;
  aspectRatio?: number;
  hasAlpha?: boolean;
  durationSec?: number;
  thumbnailDataUrl?: string;
  /** Stored inside the same OmniFlowCustomAssetVault 'assets' store (no duplicate DB). */
  binaryBlob?: Blob;
  binaryArrayBuffer?: ArrayBuffer;
  scan3d?: Glb3dScanMetadata;
  warnings?: string[];
}

export interface CustomAssetVaultBatchProgress {
  processedFiles: number;
  totalFiles: number;
  percentage: number;
  message: string;
  charactersImported: number;
  propsImported: number;
  backgroundsImported: number;
  media2dImported?: number;
  audioImported?: number;
  assets3dImported?: number;
  skippedFiles?: number;
}

export interface CustomAssetVaultImportSummary {
  totalFiles: number;
  succeededFiles: number;
  failedFiles: number;
  totalAssetsImported: number;
  charactersImported: number;
  propsImported: number;
  backgroundsImported: number;
  media2dImported?: number;
  audioImported?: number;
  assets3dImported?: number;
  skippedFiles?: number;
  warnings?: string[];
}

export const CUSTOM_ASSET_VAULT_DB_NAME = 'OmniFlowCustomAssetVault';
export const CUSTOM_ASSET_VAULT_DB_VERSION = 1;
export const CUSTOM_ASSET_VAULT_STORE_NAME = 'assets';
export const CUSTOM_ASSET_VAULT_IMPORT_BATCH_SIZE = 20;
export const CUSTOM_ASSET_VAULT_CHANGED_EVENT = 'omniflow:custom-asset-vault-changed';

// Default strictly OFF on every page load so single JSONs render untouched unless user turns Vault ON
let vaultEnabledState = false;
let cachedVaultItems: CustomAssetVaultItem[] = [];
let cachedVaultAssetLibrary: BlueprintAssetLibrary | null = null;
let vaultRevision = 0;
let hydrationPromise: Promise<CustomAssetVaultItem[]> | null = null;
const vaultListeners = new Set<() => void>();
const selectedPromptKeys = new Set<string>();

function notifyVaultChanged(): void {
  vaultRevision += 1;
  rebuildCachedAssetLibrary();
  vaultListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(CUSTOM_ASSET_VAULT_CHANGED_EVENT, {
          detail: {
            enabled: vaultEnabledState,
            count: cachedVaultItems.length,
            revision: vaultRevision,
          },
        }),
      );
    }
  } catch {
    // ignore dispatch errors
  }
}

export function subscribeCustomAssetVault(listener: () => void): () => void {
  vaultListeners.add(listener);
  return () => {
    vaultListeners.delete(listener);
  };
}

export function getCustomAssetVaultRevision(): number {
  return vaultRevision;
}

export function isCustomAssetVaultEnabled(): boolean {
  return vaultEnabledState;
}

export function setCustomAssetVaultEnabled(enabled: boolean): void {
  const next = Boolean(enabled);
  if (vaultEnabledState === next) return;
  vaultEnabledState = next;
  if (next && !hydrationPromise) {
    void hydrateCustomAssetVaultFromDb();
  }
  notifyVaultChanged();
}

export function getCachedCustomAssetVaultItems(): CustomAssetVaultItem[] {
  return cachedVaultItems;
}

export function getCachedVaultAssetLibrary(): BlueprintAssetLibrary | null {
  return cachedVaultAssetLibrary;
}

export function normalizeVaultAssetKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/^#\//, '')
    .replace(/^assetLibrary[/.]/i, '')
    .replace(/^(backgrounds|characters|props|media)[/.]/i, '')
    .trim()
    .slice(0, 80);
}

function makeCompositeKey(category: CustomAssetVaultCategory, id: string): string {
  return `${category}:${id.toLowerCase()}`;
}

function openCustomAssetVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(
      CUSTOM_ASSET_VAULT_DB_NAME,
      CUSTOM_ASSET_VAULT_DB_VERSION,
    );
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CUSTOM_ASSET_VAULT_STORE_NAME)) {
        const store = db.createObjectStore(CUSTOM_ASSET_VAULT_STORE_NAME, {
          keyPath: 'compositeKey',
        });
        store.createIndex('category', 'category', { unique: false });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error || new Error('Failed to open OmniFlowCustomAssetVault IndexedDB'));
  });
}

function rebuildCachedAssetLibrary(): void {
  if (cachedVaultItems.length === 0) {
    cachedVaultAssetLibrary = null;
    return;
  }
  const backgrounds: Record<string, BlueprintAssetBackgroundDef> = {};
  const characters: Record<string, BlueprintAssetCharacterDef> = {};
  const props: Record<string, BlueprintAssetPropDef> = {};
  const media: Record<string, BlueprintAssetMediaEntry> = {};

  for (const item of cachedVaultItems) {
    if (!item || !item.id || !item.payload) continue;
    if (item.mediaDeps) {
      for (const [mk, mv] of Object.entries(item.mediaDeps)) {
        if (mk && mv && !media[mk]) {
          media[mk] = mv;
        }
      }
    }
    if (item.category === 'characters') {
      characters[item.id] = item.payload as BlueprintAssetCharacterDef;
    } else if (item.category === 'props') {
      props[item.id] = item.payload as BlueprintAssetPropDef;
    } else if (item.category === 'backgrounds') {
      backgrounds[item.id] = item.payload as BlueprintAssetBackgroundDef;
    }
  }

  cachedVaultAssetLibrary = {
    ...(Object.keys(backgrounds).length > 0 ? { backgrounds } : {}),
    ...(Object.keys(characters).length > 0 ? { characters } : {}),
    ...(Object.keys(props).length > 0 ? { props } : {}),
    ...(Object.keys(media).length > 0 ? { media } : {}),
  };
}

export async function hydrateCustomAssetVaultFromDb(
  force = false,
): Promise<CustomAssetVaultItem[]> {
  if (!force && !vaultEnabledState) {
    return cachedVaultItems;
  }
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return cachedVaultItems;
  }
  if (!hydrationPromise) {
    hydrationPromise = (async () => {
      try {
        const db = await openCustomAssetVaultDb();
        const items = await new Promise<CustomAssetVaultItem[]>((resolve, reject) => {
          const tx = db.transaction(CUSTOM_ASSET_VAULT_STORE_NAME, 'readonly');
          const req = tx.objectStore(CUSTOM_ASSET_VAULT_STORE_NAME).getAll();
          req.onsuccess = () => resolve((req.result as CustomAssetVaultItem[]) || []);
          req.onerror = () => reject(req.error);
        });
        db.close();
        cachedVaultItems = items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        notifyVaultChanged();
      } catch {
        // fallback cleanly to in-memory cache
      }
      return cachedVaultItems;
    })().finally(() => {
      hydrationPromise = null;
    });
  }
  return hydrationPromise;
}

async function putVaultItemsBatchInDb(items: CustomAssetVaultItem[]): Promise<void> {
  if (items.length === 0) return;
  const byKey = new Map<string, CustomAssetVaultItem>();
  for (const existing of cachedVaultItems) {
    byKey.set(existing.compositeKey, existing);
  }
  for (const nextItem of items) {
    const prev = byKey.get(nextItem.compositeKey);
    byKey.set(nextItem.compositeKey, {
      ...nextItem,
      createdAt: prev?.createdAt || nextItem.createdAt,
    });
  }

  if (typeof window !== 'undefined' && 'indexedDB' in window) {
    try {
      const db = await openCustomAssetVaultDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(CUSTOM_ASSET_VAULT_STORE_NAME, 'readwrite');
        const store = tx.objectStore(CUSTOM_ASSET_VAULT_STORE_NAME);
        for (const item of items) {
          store.put(item);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch {
      // keep in-memory cache even if IDB quota/privacy fails
    }
  }

  cachedVaultItems = Array.from(byKey.values()).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
  );
  notifyVaultChanged();
}

/**
 * Inserts or updates pre-built CustomAssetVaultItem records (e.g. sanitized SVG vectors
 * or validated PNG/WebP cutouts) into IndexedDB and notifies subscribers.
 */
export async function upsertCustomAssetVaultItems(
  items: CustomAssetVaultItem[],
): Promise<CustomAssetVaultItem[]> {
  if (!Array.isArray(items) || items.length === 0) return [];
  await hydrateCustomAssetVaultFromDb(true);
  await putVaultItemsBatchInDb(items);
  return items;
}

export async function saveRiggedAssetsToVault(
  items: CustomAssetVaultItem[],
  opts?: { enableVault?: boolean },
): Promise<{ savedCount: number; compositeKeys: string[]; vaultEnabled: boolean }> {
  if (!Array.isArray(items) || items.length === 0) {
    return { savedCount: 0, compositeKeys: [], vaultEnabled: vaultEnabledState };
  }
  const now = Date.now();
  const normalized: CustomAssetVaultItem[] = [];
  for (const item of items) {
    const cleanId = normalizeVaultAssetKey(item?.id) || normalizeVaultAssetKey(item?.label);
    if (!cleanId || !item?.payload) continue;
    normalized.push({
      ...item,
      id: cleanId,
      compositeKey: makeCompositeKey(item.category, cleanId),
      updatedAt: now,
      createdAt: item.createdAt || now,
    });
  }
  if (normalized.length === 0) {
    return { savedCount: 0, compositeKeys: [], vaultEnabled: vaultEnabledState };
  }
  await upsertCustomAssetVaultItems(normalized);
  if (opts?.enableVault !== false && !vaultEnabledState) {
    setCustomAssetVaultEnabled(true);
  }
  return {
    savedCount: normalized.length,
    compositeKeys: normalized.map((n) => n.compositeKey),
    vaultEnabled: vaultEnabledState,
  };
}

export async function deleteCustomAssetVaultItem(compositeKey: string): Promise<void> {
  if (typeof window !== 'undefined' && 'indexedDB' in window) {
    try {
      const db = await openCustomAssetVaultDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(CUSTOM_ASSET_VAULT_STORE_NAME, 'readwrite');
        tx.objectStore(CUSTOM_ASSET_VAULT_STORE_NAME).delete(compositeKey);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch {
      // ignore
    }
  }
  cachedVaultItems = cachedVaultItems.filter((item) => item.compositeKey !== compositeKey);
  selectedPromptKeys.delete(compositeKey);
  notifyVaultChanged();
}

export async function clearCustomAssetVault(): Promise<void> {
  if (typeof window !== 'undefined' && 'indexedDB' in window) {
    try {
      const db = await openCustomAssetVaultDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(CUSTOM_ASSET_VAULT_STORE_NAME, 'readwrite');
        tx.objectStore(CUSTOM_ASSET_VAULT_STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch {
      // ignore
    }
  }
  cachedVaultItems = [];
  selectedPromptKeys.clear();
  notifyVaultChanged();
}

function countShapesInAssetPayload(
  category: CustomAssetVaultCategory,
  payload: Record<string, unknown>,
): number {
  let count = 0;
  const countList = (list: unknown) => (Array.isArray(list) ? list.length : 0);
  if (category === 'backgrounds') {
    count += countList(payload.backgroundShapes);
    if (Array.isArray(payload.layers)) {
      for (const layer of payload.layers) {
        if (layer && typeof layer === 'object') {
          count += Math.max(1, countList((layer as Record<string, unknown>).shapes));
        }
      }
    }
    if (count === 0 && (payload.canvasGradient || payload.canvasBaseColor)) {
      count = 1;
    }
    return count;
  }

  count += countList(payload.customShapes);
  const views = payload.views as Record<string, unknown> | undefined;
  if (views && typeof views === 'object') {
    count += countList(views.front) + countList(views.side) + countList(views.back);
  }
  if (count === 0 && typeof payload.spriteUrl === 'string' && payload.spriteUrl.trim()) {
    count = 1;
  }
  return count;
}

function collectMediaKeysFromShapes(
  shapes: BlueprintCustomShape[] | undefined,
  outKeys: Set<string>,
  depth = 0,
): void {
  if (!Array.isArray(shapes) || depth > 4) return;
  for (const sh of shapes) {
    if (!sh) continue;
    if (typeof sh.src === 'string') {
      const m =
        sh.src.trim().match(/^#\/assetLibrary\/media\/([^/\s]+)$/i) ||
        sh.src.trim().match(/^media:([^\s]+)$/i);
      if (m && m[1]) outKeys.add(m[1]);
    }
    if (Array.isArray(sh.clipChildren)) {
      collectMediaKeysFromShapes(sh.clipChildren, outKeys, depth + 1);
    }
  }
}

function collectAssetMediaDeps(
  payload: Record<string, unknown>,
  fileMediaMap?: Record<string, BlueprintAssetMediaEntry>,
): Record<string, BlueprintAssetMediaEntry> | undefined {
  if (!fileMediaMap) return undefined;
  const keys = new Set<string>();
  collectMediaKeysFromShapes(payload.customShapes as BlueprintCustomShape[] | undefined, keys);
  collectMediaKeysFromShapes(payload.backgroundShapes as BlueprintCustomShape[] | undefined, keys);
  const views = payload.views as Record<string, BlueprintCustomShape[] | undefined> | undefined;
  if (views && typeof views === 'object') {
    collectMediaKeysFromShapes(views.front, keys);
    collectMediaKeysFromShapes(views.side, keys);
    collectMediaKeysFromShapes(views.back, keys);
  }
  if (Array.isArray(payload.layers)) {
    for (const layer of payload.layers) {
      if (layer && typeof layer === 'object') {
        const layerRec = layer as Record<string, unknown>;
        if (typeof layerRec.imageUrl === 'string') {
          const m =
            layerRec.imageUrl.trim().match(/^#\/assetLibrary\/media\/([^/\s]+)$/i) ||
            layerRec.imageUrl.trim().match(/^media:([^\s]+)$/i);
          if (m && m[1]) keys.add(m[1]);
        }
        collectMediaKeysFromShapes(
          layerRec.shapes as BlueprintCustomShape[] | undefined,
          keys,
        );
      }
    }
  }
  if (keys.size === 0) return undefined;

  const deps: Record<string, BlueprintAssetMediaEntry> = {};
  const mediaEntries = Object.entries(fileMediaMap);
  for (const k of keys) {
    const direct = fileMediaMap[k];
    if (direct !== undefined) {
      deps[k] = direct;
      continue;
    }
    const lower = k.toLowerCase();
    const ciHit = mediaEntries.find(([mk]) => mk.toLowerCase() === lower);
    if (ciHit) {
      deps[k] = ciHit[1];
    }
  }
  return Object.keys(deps).length > 0 ? deps : undefined;
}

function sanitizeLabel(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim().slice(0, 64);
  }
  return fallback;
}

export function extractCustomAssetsFromParsedJson(
  parsed: unknown,
  sourceFile = 'uploaded.json',
): CustomAssetVaultItem[] {
  if (!parsed || typeof parsed !== 'object') return [];
  const now = Date.now();
  const extracted = new Map<string, CustomAssetVaultItem>();

  const pushAsset = (
    category: CustomAssetVaultCategory,
    rawId: unknown,
    rawLabel: unknown,
    payload: Record<string, unknown>,
    fileMediaMap?: Record<string, BlueprintAssetMediaEntry>,
    explicitMediaDeps?: Record<string, BlueprintAssetMediaEntry>,
  ) => {
    const cleanId = normalizeVaultAssetKey(rawId);
    if (!cleanId) return;
    const compositeKey = makeCompositeKey(category, cleanId);
    const label = sanitizeLabel(rawLabel, cleanId);
    const mediaDeps = explicitMediaDeps || collectAssetMediaDeps(payload, fileMediaMap);
    extracted.set(compositeKey, {
      compositeKey,
      id: cleanId,
      category,
      label,
      sourceFile,
      shapeCount: countShapesInAssetPayload(category, payload),
      createdAt: now,
      updatedAt: now,
      payload: payload as
        | BlueprintAssetCharacterDef
        | BlueprintAssetPropDef
        | BlueprintAssetBackgroundDef,
      ...(mediaDeps ? { mediaDeps } : {}),
    });
  };

  // Support exported OmniFlow Custom Asset Vault backup format
  if (!Array.isArray(parsed)) {
    const root = parsed as Record<string, unknown>;
    if (root.schema === 'omniflow-custom-asset-vault-v1' && Array.isArray(root.items)) {
      for (const rawItem of root.items) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const item = rawItem as Record<string, unknown>;
        const cat = item.category;
        if (cat !== 'characters' && cat !== 'props' && cat !== 'backgrounds') continue;
        if (!item.payload || typeof item.payload !== 'object') continue;
        pushAsset(
          cat,
          item.id || item.label,
          item.label || item.id,
          item.payload as Record<string, unknown>,
          undefined,
          item.mediaDeps && typeof item.mediaDeps === 'object'
            ? (item.mediaDeps as Record<string, BlueprintAssetMediaEntry>)
            : undefined,
        );
      }
    }

    // Support Custom Character Library JSON export format
    if (Array.isArray(root.customCharacters)) {
      for (const rawChar of root.customCharacters) {
        if (!rawChar || typeof rawChar !== 'object') continue;
        const ch = rawChar as Record<string, unknown>;
        const id = ch.characterId || ch.id || ch.name;
        if (!id) continue;
        pushAsset('characters', id, ch.name || id, {
          name: ch.name || id,
          characterId: id,
          style: 'custom',
          spriteUrl: ch.spriteUrl,
          scale: ch.defaultScale,
          voiceProfile: ch.voiceProfile,
        });
      }
    }

    // Primary `assetLibrary` extraction (highest fidelity)
    const assetLib =
      root.assetLibrary && typeof root.assetLibrary === 'object' && !Array.isArray(root.assetLibrary)
        ? (root.assetLibrary as BlueprintAssetLibrary)
        : undefined;
    const fileMediaMap = assetLib?.media;

    if (assetLib?.characters && typeof assetLib.characters === 'object') {
      for (const [k, def] of Object.entries(assetLib.characters)) {
        if (!def || typeof def !== 'object') continue;
        pushAsset(
          'characters',
          k,
          def.name || k,
          def as unknown as Record<string, unknown>,
          fileMediaMap,
        );
      }
    }
    if (assetLib?.props && typeof assetLib.props === 'object') {
      for (const [k, def] of Object.entries(assetLib.props)) {
        if (!def || typeof def !== 'object') continue;
        pushAsset(
          'props',
          k,
          def.label || k,
          def as unknown as Record<string, unknown>,
          fileMediaMap,
        );
      }
    }
    if (assetLib?.backgrounds && typeof assetLib.backgrounds === 'object') {
      for (const [k, def] of Object.entries(assetLib.backgrounds)) {
        if (!def || typeof def !== 'object') continue;
        const rec = def as unknown as Record<string, unknown>;
        pushAsset('backgrounds', k, rec.title || rec.name || k, rec, fileMediaMap);
      }
    }

    // Also extract inline reusable characters, props, and custom backgrounds from shots[] / scenes[]
    const shotSources: BlueprintShotSpec[] = [];
    if (Array.isArray(root.shots)) {
      for (const s of root.shots) {
        if (s && typeof s === 'object') shotSources.push(s as BlueprintShotSpec);
      }
    }
    if (Array.isArray(root.scenes)) {
      for (const sc of root.scenes) {
        if (!sc || typeof sc !== 'object') continue;
        const scRec = sc as Record<string, unknown>;
        const customAnim = scRec.customAnim as Record<string, unknown> | undefined;
        if (customAnim?.blueprintShot && typeof customAnim.blueprintShot === 'object') {
          shotSources.push(customAnim.blueprintShot as BlueprintShotSpec);
        } else if (
          Array.isArray(scRec.characters) ||
          Array.isArray(scRec.props) ||
          Array.isArray(scRec.backgroundShapes)
        ) {
          shotSources.push(sc as unknown as BlueprintShotSpec);
        }
      }
    }

    for (let sIdx = 0; sIdx < shotSources.length; sIdx++) {
      const shot = shotSources[sIdx];
      const shotRec = shot as unknown as Record<string, unknown>;
      const bgId = normalizeVaultAssetKey(
        shot.backgroundAssetRef || shot.backgroundRef || shotRec.shotId || shotRec.id,
      );
      const hasCustomBg = Boolean(
        (Array.isArray(shot.backgroundShapes) && shot.backgroundShapes.length > 0) ||
          (Array.isArray(shot.layers) && shot.layers.length > 0) ||
          (shot.background === 'blank_canvas' && (shot.canvasGradient || shot.canvasBaseColor)),
      );
      if (bgId && hasCustomBg && !extracted.has(makeCompositeKey('backgrounds', bgId))) {
        pushAsset(
          'backgrounds',
          bgId,
          shotRec.title || bgId,
          {
            background: shot.background || 'blank_canvas',
            ...(shot.canvasBaseColor ? { canvasBaseColor: shot.canvasBaseColor } : {}),
            ...(shot.canvasGradient ? { canvasGradient: shot.canvasGradient } : {}),
            ...(shot.customScenePrompt ? { customScenePrompt: shot.customScenePrompt } : {}),
            ...(Array.isArray(shot.backgroundShapes)
              ? { backgroundShapes: shot.backgroundShapes }
              : {}),
            ...(Array.isArray(shot.layers) ? { layers: shot.layers } : {}),
          },
          fileMediaMap,
        );
      }

      if (Array.isArray(shot.characters)) {
        for (const rawCh of shot.characters) {
          if (!rawCh || typeof rawCh !== 'object') continue;
          const ch = rawCh as BlueprintCharacterSpec & Record<string, unknown>;
          const chKey = normalizeVaultAssetKey(ch.assetRef || ch.characterId || ch.id || ch.name);
          const hasCustomChar = Boolean(
            (Array.isArray(ch.customShapes) && ch.customShapes.length > 0) ||
              (ch.views && (ch.views.front?.length || ch.views.side?.length || ch.views.back?.length)) ||
              (typeof ch.spriteUrl === 'string' && ch.spriteUrl.trim()) ||
              (Array.isArray(ch.partKeyframes) && ch.partKeyframes.length > 0) ||
              ch.characterPreset ||
              (ch.appearance && Object.keys(ch.appearance).length > 0),
          );
          if (chKey && hasCustomChar && !extracted.has(makeCompositeKey('characters', chKey))) {
            const charDef: BlueprintAssetCharacterDef = {
              ...(ch.name ? { name: ch.name } : {}),
              ...(ch.role ? { role: ch.role } : {}),
              ...(ch.style ? { style: ch.style } : {}),
              ...(ch.characterPreset ? { characterPreset: ch.characterPreset } : {}),
              ...(ch.outfitType ? { outfitType: ch.outfitType } : {}),
              ...(ch.topColor ? { topColor: ch.topColor } : {}),
              ...(ch.bottomColor ? { bottomColor: ch.bottomColor } : {}),
              ...(ch.accentColor ? { accentColor: ch.accentColor } : {}),
              ...(ch.hairStyle ? { hairStyle: ch.hairStyle } : {}),
              ...(ch.hairColor ? { hairColor: ch.hairColor } : {}),
              ...(ch.skinTone ? { skinTone: ch.skinTone } : {}),
              ...(ch.beardStyle ? { beardStyle: ch.beardStyle } : {}),
              ...(ch.headgear ? { headgear: ch.headgear } : {}),
              ...(ch.eyewear ? { eyewear: ch.eyewear } : {}),
              ...(ch.voiceProfile ? { voiceProfile: ch.voiceProfile } : {}),
              ...(typeof ch.scale === 'number' ? { scale: ch.scale } : {}),
              ...(ch.appearance ? { appearance: ch.appearance } : {}),
              ...(Array.isArray(ch.customShapes) ? { customShapes: ch.customShapes } : {}),
              ...(ch.views ? { views: ch.views } : {}),
              ...(Array.isArray(ch.partKeyframes) ? { partKeyframes: ch.partKeyframes } : {}),
              ...(ch.spriteUrl ? { spriteUrl: ch.spriteUrl } : {}),
              ...(ch.baseSpriteId ? { baseSpriteId: ch.baseSpriteId } : {}),
              ...(ch.libraryPosePackId ? { libraryPosePackId: ch.libraryPosePackId } : {}),
            };
            pushAsset(
              'characters',
              chKey,
              ch.name || chKey,
              charDef as unknown as Record<string, unknown>,
              fileMediaMap,
            );
          }
        }
      }

      if (Array.isArray(shot.props)) {
        for (const rawPr of shot.props) {
          if (!rawPr || typeof rawPr !== 'object') continue;
          const pr = rawPr as BlueprintPropSpec & Record<string, unknown>;
          const prKey = normalizeVaultAssetKey(pr.assetRef || pr.propId || pr.id || pr.label);
          const hasCustomProp = Boolean(
            (Array.isArray(pr.customShapes) && pr.customShapes.length > 0) ||
              (pr.views && (pr.views.front?.length || pr.views.side?.length || pr.views.back?.length)) ||
              (Array.isArray(pr.partKeyframes) && pr.partKeyframes.length > 0),
          );
          if (prKey && hasCustomProp && !extracted.has(makeCompositeKey('props', prKey))) {
            const propDef: BlueprintAssetPropDef = {
              ...(pr.type ? { type: pr.type } : {}),
              ...(pr.label ? { label: pr.label } : {}),
              ...(typeof pr.scale === 'number' ? { scale: pr.scale } : {}),
              ...(pr.layer ? { layer: pr.layer } : {}),
              ...(Array.isArray(pr.customShapes) ? { customShapes: pr.customShapes } : {}),
              ...(pr.views ? { views: pr.views } : {}),
              ...(Array.isArray(pr.partKeyframes) ? { partKeyframes: pr.partKeyframes } : {}),
            };
            pushAsset(
              'props',
              prKey,
              pr.label || prKey,
              propDef as unknown as Record<string, unknown>,
              fileMediaMap,
            );
          }
        }
      }
    }

    // Standalone single-asset JSON object (e.g. { characterId, customShapes } or { propId, customShapes } or { backgroundShapes })
    if (extracted.size === 0) {
      if (
        (typeof root.characterId === 'string' || typeof root.role === 'string') &&
        (Array.isArray(root.customShapes) || root.views || typeof root.spriteUrl === 'string')
      ) {
        const key = root.characterId || root.id || root.name || sourceFile.replace(/\.json$/i, '');
        pushAsset('characters', key, root.name || key, root);
      } else if (
        (typeof root.propId === 'string' || root.type) &&
        (Array.isArray(root.customShapes) || root.views)
      ) {
        const key = root.propId || root.id || root.label || sourceFile.replace(/\.json$/i, '');
        pushAsset('props', key, root.label || key, root);
      } else if (Array.isArray(root.backgroundShapes) || Array.isArray(root.layers)) {
        const key = root.backgroundId || root.id || root.title || sourceFile.replace(/\.json$/i, '');
        pushAsset('backgrounds', key, root.title || key, root);
      }
    }
  }

  return Array.from(extracted.values());
}

/**
 * Bulk imports any number of `.json` files (dozens or hundreds at once) in async batches of 20
 * with live progress feedback so mobile UI remains completely responsive.
 */
export async function bulkImportFilesToAssetVault(
  fileList: FileList | File[],
  onProgress?: (progress: CustomAssetVaultBatchProgress) => void,
): Promise<CustomAssetVaultImportSummary> {
  const files = Array.from(fileList || []).filter(
    (f) => f && (f.name.toLowerCase().endsWith('.json') || f.type === 'application/json' || f.type === ''),
  );
  const totalFiles = files.length;
  let processedFiles = 0;
  let succeededFiles = 0;
  let failedFiles = 0;
  let charactersImported = 0;
  let propsImported = 0;
  let backgroundsImported = 0;

  if (totalFiles === 0) {
    return {
      totalFiles: 0,
      succeededFiles: 0,
      failedFiles: 0,
      totalAssetsImported: 0,
      charactersImported: 0,
      propsImported: 0,
      backgroundsImported: 0,
    };
  }

  await hydrateCustomAssetVaultFromDb(true);

  for (let i = 0; i < totalFiles; i += CUSTOM_ASSET_VAULT_IMPORT_BATCH_SIZE) {
    const batch = files.slice(i, i + CUSTOM_ASSET_VAULT_IMPORT_BATCH_SIZE);
    const batchItems: CustomAssetVaultItem[] = [];

    const parsedBatch = await Promise.all(
      batch.map(async (file) => {
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          const items = extractCustomAssetsFromParsedJson(parsed, file.name);
          return { ok: true as const, items };
        } catch {
          return { ok: false as const, items: [] as CustomAssetVaultItem[] };
        }
      }),
    );

    for (const res of parsedBatch) {
      processedFiles += 1;
      if (res.ok) {
        succeededFiles += 1;
        for (const item of res.items) {
          batchItems.push(item);
          if (item.category === 'characters') charactersImported += 1;
          else if (item.category === 'props') propsImported += 1;
          else if (item.category === 'backgrounds') backgroundsImported += 1;
        }
      } else {
        failedFiles += 1;
      }
    }

    if (batchItems.length > 0) {
      await putVaultItemsBatchInDb(batchItems);
    }

    onProgress?.({
      processedFiles,
      totalFiles,
      percentage: Math.round((processedFiles / totalFiles) * 100),
      message: `Importing ${processedFiles}/${totalFiles} files...`,
      charactersImported,
      propsImported,
      backgroundsImported,
    });

    // Yield between batches so mobile browser paints progress smoothly
    await new Promise<void>((resolve) => {
      if (typeof window !== 'undefined') {
        window.setTimeout(resolve, 0);
      } else {
        resolve();
      }
    });
  }

  return {
    totalFiles,
    succeededFiles,
    failedFiles,
    totalAssetsImported: charactersImported + propsImported + backgroundsImported,
    charactersImported,
    propsImported,
    backgroundsImported,
  };
}

export function exportCustomAssetVaultJson(): string {
  const counts = {
    characters: cachedVaultItems.filter((i) => i.category === 'characters').length,
    props: cachedVaultItems.filter((i) => i.category === 'props').length,
    backgrounds: cachedVaultItems.filter((i) => i.category === 'backgrounds').length,
  };
  return JSON.stringify(
    {
      schema: 'omniflow-custom-asset-vault-v1',
      exportedAt: new Date().toISOString(),
      totalItems: cachedVaultItems.length,
      counts,
      assetLibrary: cachedVaultAssetLibrary || {},
      items: cachedVaultItems,
    },
    null,
    2,
  );
}

/**
 * Merges cached IndexedDB vault entries underneath the active JSON's `assetLibrary`
 * ONLY when `isCustomAssetVaultEnabled()` is `true`.
 * When `false` (`Single JSON Only: OFF`), strictly returns `docAssetLibrary` untouched.
 */
export function mergeVaultIntoAssetLibrary(
  docAssetLibrary?: BlueprintAssetLibrary,
): BlueprintAssetLibrary | undefined {
  if (!vaultEnabledState) return docAssetLibrary;
  const vaultLib = cachedVaultAssetLibrary;
  if (!vaultLib) return docAssetLibrary;

  const backgrounds = {
    ...(vaultLib.backgrounds || {}),
    ...(docAssetLibrary?.backgrounds || {}),
  };
  const characters = {
    ...(vaultLib.characters || {}),
    ...(docAssetLibrary?.characters || {}),
  };
  const props = {
    ...(vaultLib.props || {}),
    ...(docAssetLibrary?.props || {}),
  };
  const media = {
    ...(vaultLib.media || {}),
    ...(docAssetLibrary?.media || {}),
  };

  return {
    ...(docAssetLibrary || {}),
    ...(Object.keys(backgrounds).length > 0 ? { backgrounds } : {}),
    ...(Object.keys(characters).length > 0 ? { characters } : {}),
    ...(Object.keys(props).length > 0 ? { props } : {}),
    ...(Object.keys(media).length > 0 ? { media } : {}),
  };
}

export function findKeyInMapCaseInsensitive<T>(
  map: Record<string, T> | undefined,
  rawKey?: string,
): T | undefined {
  if (!map || !rawKey) return undefined;
  if (Object.prototype.hasOwnProperty.call(map, rawKey)) return map[rawKey];
  const lower = rawKey.toLowerCase();
  for (const [k, val] of Object.entries(map)) {
    if (k.toLowerCase() === lower) return val;
  }
  return undefined;
}

// ============================================================================
// BATCH 8: 2D/3D Vault Helpers, Multi-Select, 3D Auto-Scanner, Smart ZIP & Portable Bundle
// ============================================================================

export function resolveVaultItemDomain(item: CustomAssetVaultItem): CustomAssetVaultDomain {
  if (item.vaultDomain === '3d') return '3d';
  if (item.vaultDomain === '2d') return '2d';
  if (item.subCategory?.startsWith('3d_')) return '3d';
  if (item.scan3d) return '3d';
  return '2d';
}

export function resolveVaultItemSubCategory(item: CustomAssetVaultItem): CustomAssetVaultSubCategory {
  if (item.subCategory) return item.subCategory;
  if (item.category === 'characters') return 'characters';
  if (item.category === 'backgrounds') return 'backgrounds';
  return 'props';
}

export function mapSubCategoryToLegacyCategory(
  sub: CustomAssetVaultSubCategory,
): CustomAssetVaultCategory {
  if (sub === 'characters' || sub === '3d_characters') return 'characters';
  if (sub === 'backgrounds' || sub === '3d_environments_buildings') return 'backgrounds';
  return 'props';
}

export function makeTypedVaultCompositeKey(
  domain: CustomAssetVaultDomain,
  subCategory: CustomAssetVaultSubCategory,
  id: string,
): string {
  const cleanId = id.toLowerCase();
  if (domain === '2d' && (subCategory === 'characters' || subCategory === 'props' || subCategory === 'backgrounds')) {
    return `${subCategory}:${cleanId}`;
  }
  return `${domain}:${subCategory}:${cleanId}`;
}

export function getSelectedVaultPromptKeys(): string[] {
  if (!vaultEnabledState) return [];
  return Array.from(selectedPromptKeys);
}

export function isVaultItemSelectedForPrompt(compositeKey: string): boolean {
  if (!vaultEnabledState) return false;
  return selectedPromptKeys.has(compositeKey);
}

export function toggleVaultItemPromptSelection(compositeKey: string): boolean {
  if (!vaultEnabledState) return false;
  if (selectedPromptKeys.has(compositeKey)) {
    selectedPromptKeys.delete(compositeKey);
    notifyVaultChanged();
    return false;
  }
  selectedPromptKeys.add(compositeKey);
  notifyVaultChanged();
  return true;
}

export function setVaultItemsPromptSelection(keys: string[], selected: boolean): void {
  if (!vaultEnabledState) return;
  for (const k of keys) {
    if (!k) continue;
    if (selected) selectedPromptKeys.add(k);
    else selectedPromptKeys.delete(k);
  }
  notifyVaultChanged();
}

export function clearVaultPromptSelection(): void {
  if (selectedPromptKeys.size === 0) return;
  selectedPromptKeys.clear();
  notifyVaultChanged();
}

/**
 * Returns selected Vault items for AI Prompt / Context JSON ONLY when Vault is ON.
 * Strictly returns `[]` when `Use Vault Assets` is OFF (zero-leakage guarantee).
 */
export function getSelectedVaultItemsForPrompt(): CustomAssetVaultItem[] {
  if (!vaultEnabledState) return [];
  if (selectedPromptKeys.size === 0) return [];
  return cachedVaultItems.filter((it) => selectedPromptKeys.has(it.compositeKey));
}

/**
 * Finds a Vault item by `id` (or `compositeKey`) ONLY when `Use Vault Assets` is ON.
 */
export function findEnabledVaultItemById(idOrKey: string): CustomAssetVaultItem | null {
  if (!vaultEnabledState || !idOrKey) return null;
  const trimmed = idOrKey.trim();
  if (!trimmed) return null;
  const direct = cachedVaultItems.find((it) => it.compositeKey === trimmed);
  if (direct) return direct;
  const lower = trimmed.toLowerCase();
  const byId = cachedVaultItems.find((it) => it.id.toLowerCase() === lower);
  return byId || null;
}

/**
 * Lazy runtime binary getter — strictly returns `null` when `Use Vault Assets` is OFF.
 */
export async function getVaultItemBinaryBlob(idOrKey: string): Promise<Blob | null> {
  if (!vaultEnabledState) return null;
  const item = findEnabledVaultItemById(idOrKey);
  if (!item) return null;
  if (item.binaryBlob instanceof Blob) return item.binaryBlob;
  if (item.binaryArrayBuffer) {
    return new Blob([item.binaryArrayBuffer], {
      type: item.mimeType || 'application/octet-stream',
    });
  }
  if (typeof window !== 'undefined' && 'indexedDB' in window) {
    try {
      const db = await openCustomAssetVaultDb();
      const rec = await new Promise<CustomAssetVaultItem | undefined>((resolve) => {
        const tx = db.transaction(CUSTOM_ASSET_VAULT_STORE_NAME, 'readonly');
        const req = tx.objectStore(CUSTOM_ASSET_VAULT_STORE_NAME).get(item.compositeKey);
        req.onsuccess = () => resolve(req.result as CustomAssetVaultItem | undefined);
        req.onerror = () => resolve(undefined);
      });
      db.close();
      if (rec?.binaryBlob instanceof Blob) return rec.binaryBlob;
      if (rec?.binaryArrayBuffer) {
        return new Blob([rec.binaryArrayBuffer], {
          type: rec.mimeType || 'application/octet-stream',
        });
      }
    } catch {
      return null;
    }
  }
  return null;
}

export async function getVaultItemArrayBuffer(idOrKey: string): Promise<ArrayBuffer | null> {
  if (!vaultEnabledState) return null;
  const item = findEnabledVaultItemById(idOrKey);
  if (!item) return null;
  if (item.binaryArrayBuffer) return item.binaryArrayBuffer;
  const blob = await getVaultItemBinaryBlob(item.compositeKey);
  if (!blob) return null;
  try {
    return await blob.arrayBuffer();
  } catch {
    return null;
  }
}

export async function recategorizeCustomAssetVaultItem(
  compositeKey: string,
  nextDomain: CustomAssetVaultDomain,
  nextSubCategory: CustomAssetVaultSubCategory,
): Promise<CustomAssetVaultItem | null> {
  const existing = cachedVaultItems.find((it) => it.compositeKey === compositeKey);
  if (!existing) return null;
  const nextLegacyCat = mapSubCategoryToLegacyCategory(nextSubCategory);
  const nextKey = makeTypedVaultCompositeKey(nextDomain, nextSubCategory, existing.id);
  const updated: CustomAssetVaultItem = {
    ...existing,
    compositeKey: nextKey,
    category: nextLegacyCat,
    vaultDomain: nextDomain,
    subCategory: nextSubCategory,
    updatedAt: Date.now(),
  };

  if (nextKey !== compositeKey) {
    await deleteCustomAssetVaultItem(compositeKey);
    if (selectedPromptKeys.has(compositeKey)) {
      selectedPromptKeys.delete(compositeKey);
      selectedPromptKeys.add(nextKey);
    }
  }
  await putVaultItemsBatchInDb([updated]);
  return updated;
}

// ---------- Smart ZIP / Clutter Filtering & Category Guessing ----------

const SKIP_BASENAME_RE = /^(readme|license|changelog|notice|thumbs\.db|desktop\.ini|\..*)/i;
const IMAGE_2D_EXT_RE = /\.(png|webp|jpe?g|svg)$/i;
const AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a)$/i;
const GLB_EXT_RE = /\.glb$/i;
const JSON_EXT_RE = /\.json$/i;
const ZIP_EXT_RE = /\.zip$/i;

export function shouldSkipSmartImportPath(rawPath: string): boolean {
  const normalized = rawPath.replace(/\\/g, '/').trim();
  if (!normalized || normalized.endsWith('/')) return true;
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) return true;
  for (const seg of segments) {
    if (seg === '__MACOSX' || seg.startsWith('._')) return true;
  }
  const baseName = segments[segments.length - 1];
  if (SKIP_BASENAME_RE.test(baseName)) return true;
  return !(
    IMAGE_2D_EXT_RE.test(baseName) ||
    AUDIO_EXT_RE.test(baseName) ||
    GLB_EXT_RE.test(baseName) ||
    JSON_EXT_RE.test(baseName)
  );
}

export function guessVaultClassification(
  rawPath: string,
  forcedKind?: 'glb' | 'models3d' | 'audio' | 'image2d',
): { domain: CustomAssetVaultDomain; subCategory: CustomAssetVaultSubCategory; legacyCategory: CustomAssetVaultCategory } {
  const lower = rawPath.toLowerCase();
  const isAudio = forcedKind === 'audio' || AUDIO_EXT_RE.test(lower);
  if (isAudio) {
    return { domain: '2d', subCategory: 'audio', legacyCategory: 'props' };
  }
  const is3d = forcedKind === 'glb' || forcedKind === 'models3d' || GLB_EXT_RE.test(lower);
  if (is3d) {
    if (/(char|hero|actor|npc|avatar|human|person|warrior|sage|girl|boy|man|woman|rig)/.test(lower)) {
      return { domain: '3d', subCategory: '3d_characters', legacyCategory: 'characters' };
    }
    if (/(car|vehicle|bike|truck|bus|ship|boat|plane|jet|drone|dragon|creature|animal|horse|monster|beast)/.test(lower)) {
      return { domain: '3d', subCategory: '3d_vehicles_creatures', legacyCategory: 'props' };
    }
    if (/(city|building|house|temple|room|env|environment|terrain|mountain|forest|street|stage|castle|bridge)/.test(lower)) {
      return { domain: '3d', subCategory: '3d_environments_buildings', legacyCategory: 'backgrounds' };
    }
    if (/(tex|texture|albedo|normal|roughness|metallic|material|tile|brick|wood)/.test(lower)) {
      return { domain: '3d', subCategory: '3d_textures', legacyCategory: 'props' };
    }
    return { domain: '3d', subCategory: '3d_props_weapons', legacyCategory: 'props' };
  }
  // 2D / 2.5D image
  if (/(tex|texture|albedo|normal|roughness|metalness|bump|hdr|envmap)/.test(lower) && /(3d|pbr|mat)/.test(lower)) {
    return { domain: '3d', subCategory: '3d_textures', legacyCategory: 'props' };
  }
  if (/(logo|overlay|watermark|badge|hud|sticker|frame|emblem|icon)/.test(lower)) {
    return { domain: '2d', subCategory: 'overlays_logos', legacyCategory: 'props' };
  }
  if (/(bg|background|backdrop|sky|horizon|scene|stage|landscape|cityscape|forest|room)/.test(lower)) {
    return { domain: '2d', subCategory: 'backgrounds', legacyCategory: 'backgrounds' };
  }
  if (/(char|hero|speaker|avatar|person|actor|npc|mascot|presenter|face)/.test(lower)) {
    return { domain: '2d', subCategory: 'characters', legacyCategory: 'characters' };
  }
  return { domain: '2d', subCategory: 'props', legacyCategory: 'props' };
}

function fileNameToAssetId(rawPath: string): string {
  const base = rawPath.replace(/\\/g, '/').split('/').pop() || 'asset';
  const stem = base.replace(/\.[^.]+$/, '');
  const slug = stem
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return slug || `asset_${Date.now().toString(36)}`;
}

function mimeFromExt(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.glb')) return 'model/gltf-binary';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

// ---------- Zero-WebGL-Context 3D Auto-Scanner (works in Browser + Node tests) ----------

interface GltfJsonChunk {
  nodes?: Array<{ name?: string; mesh?: number; skin?: number; children?: number[]; translation?: number[] }>;
  meshes?: Array<{
    name?: string;
    primitives?: Array<{
      attributes?: Record<string, number>;
      indices?: number;
      targets?: unknown[];
    }>;
    extras?: { targetNames?: string[] };
  }>;
  skins?: Array<{ joints?: number[]; name?: string }>;
  animations?: Array<{ name?: string }>;
  accessors?: Array<{ count?: number; min?: number[]; max?: number[]; type?: string }>;
}

/**
 * Parses a `.glb` (glTF 2.0 binary) JSON chunk without requiring WebGL context.
 * Extracts `sizeMeters`, `groundNormalized`, `forwardAxis`, `triangleCount`, `animations[]`,
 * `bones[]` (up to 24), `morphTargets[]` (up to 32), `nodeNames[]` (up to 20), and soft warnings.
 */
export function scanGlbBinaryMetadata(
  arrayBuffer: ArrayBuffer,
  byteSizeOverride?: number,
): Glb3dScanMetadata {
  const byteSize = typeof byteSizeOverride === 'number' ? byteSizeOverride : arrayBuffer.byteLength;
  const warnings: string[] = [];
  const defaultMeta: Glb3dScanMetadata = {
    sourceKind: 'glb',
    sizeMeters: [1, 1, 1],
    groundNormalized: true,
    forwardAxis: '+Z',
    triangleCount: 0,
    animations: [],
    bones: [],
    morphTargets: [],
    nodeNames: [],
    byteSize,
    warnings,
  };

  if (byteSize > VAULT_GLB_WARN_BYTES) {
    warnings.push(
      `Large GLB (${(byteSize / (1024 * 1024)).toFixed(1)} MB > 10 MB recommended mobile limit).`,
    );
  }

  if (arrayBuffer.byteLength < 20) {
    warnings.push('GLB header is too short to parse; using default bounds.');
    return defaultMeta;
  }

  try {
    const view = new DataView(arrayBuffer);
    const magic = view.getUint32(0, true);
    const version = view.getUint32(4, true);
    if (magic !== 0x46546c67 || version < 2) {
      warnings.push('Invalid GLB magic/version header; using fallback metadata.');
      return defaultMeta;
    }
    const jsonChunkLen = view.getUint32(12, true);
    const jsonChunkType = view.getUint32(16, true);
    if (jsonChunkType !== 0x4e4f534a || 20 + jsonChunkLen > arrayBuffer.byteLength) {
      warnings.push('Missing or truncated GLB JSON chunk; using fallback metadata.');
      return defaultMeta;
    }
    const jsonBytes = new Uint8Array(arrayBuffer, 20, jsonChunkLen);
    const jsonText = new TextDecoder('utf-8').decode(jsonBytes);
    const gltf = JSON.parse(jsonText) as GltfJsonChunk;

    const nodes = Array.isArray(gltf.nodes) ? gltf.nodes : [];
    const meshes = Array.isArray(gltf.meshes) ? gltf.meshes : [];
    const accessors = Array.isArray(gltf.accessors) ? gltf.accessors : [];
    const skins = Array.isArray(gltf.skins) ? gltf.skins : [];
    const animationsRaw = Array.isArray(gltf.animations) ? gltf.animations : [];

    // Animations
    const animations = animationsRaw
      .map((a, idx) => (typeof a?.name === 'string' && a.name.trim() ? a.name.trim() : `clip_${idx}`))
      .slice(0, 64);

    // Node names (capped at 20)
    const nodeNames: string[] = [];
    for (const n of nodes) {
      if (nodeNames.length >= VAULT_SCAN_MAX_NODES) break;
      if (typeof n?.name === 'string' && n.name.trim() && !nodeNames.includes(n.name.trim())) {
        nodeNames.push(n.name.trim());
      }
    }

    // Bones from skins[].joints (capped at 24)
    const boneSet = new Set<string>();
    for (const skin of skins) {
      if (!Array.isArray(skin?.joints)) continue;
      for (const jIdx of skin.joints) {
        if (boneSet.size >= VAULT_SCAN_MAX_BONES) break;
        const jNode = nodes[jIdx];
        const bName =
          typeof jNode?.name === 'string' && jNode.name.trim()
            ? jNode.name.trim()
            : `bone_${jIdx}`;
        boneSet.add(bName);
      }
    }
    const bones = Array.from(boneSet).slice(0, VAULT_SCAN_MAX_BONES);

    // Morph targets (capped at 32)
    const morphSet = new Set<string>();
    let triangleCount = 0;
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    let foundBounds = false;

    for (const mesh of meshes) {
      if (Array.isArray(mesh?.extras?.targetNames)) {
        for (const tn of mesh.extras.targetNames) {
          if (morphSet.size >= VAULT_SCAN_MAX_MORPHS) break;
          if (typeof tn === 'string' && tn.trim()) morphSet.add(tn.trim());
        }
      }
      if (!Array.isArray(mesh?.primitives)) continue;
      for (const prim of mesh.primitives) {
        if (typeof prim.indices === 'number' && accessors[prim.indices]?.count) {
          triangleCount += Math.floor((accessors[prim.indices].count || 0) / 3);
        } else if (
          prim.attributes &&
          typeof prim.attributes.POSITION === 'number' &&
          accessors[prim.attributes.POSITION]?.count
        ) {
          triangleCount += Math.floor((accessors[prim.attributes.POSITION].count || 0) / 3);
        }
        if (prim.attributes && typeof prim.attributes.POSITION === 'number') {
          const posAcc = accessors[prim.attributes.POSITION];
          if (
            posAcc &&
            Array.isArray(posAcc.min) &&
            posAcc.min.length >= 3 &&
            Array.isArray(posAcc.max) &&
            posAcc.max.length >= 3
          ) {
            minX = Math.min(minX, Number(posAcc.min[0]) || 0);
            minY = Math.min(minY, Number(posAcc.min[1]) || 0);
            minZ = Math.min(minZ, Number(posAcc.min[2]) || 0);
            maxX = Math.max(maxX, Number(posAcc.max[0]) || 0);
            maxY = Math.max(maxY, Number(posAcc.max[1]) || 0);
            maxZ = Math.max(maxZ, Number(posAcc.max[2]) || 0);
            foundBounds = true;
          }
        }
        if (Array.isArray(prim.targets) && morphSet.size < VAULT_SCAN_MAX_MORPHS) {
          for (let ti = 0; ti < prim.targets.length; ti++) {
            if (morphSet.size >= VAULT_SCAN_MAX_MORPHS) break;
            if (!Array.isArray(mesh?.extras?.targetNames) || !mesh.extras.targetNames[ti]) {
              morphSet.add(`morph_${ti}`);
            }
          }
        }
      }
    }

    const round3 = (n: number) => Math.round(n * 1000) / 1000;
    const sizeMeters: [number, number, number] = foundBounds
      ? [
          round3(Math.max(0.001, maxX - minX)),
          round3(Math.max(0.001, maxY - minY)),
          round3(Math.max(0.001, maxZ - minZ)),
        ]
      : [1, 1, 1];
    // Normalized runtime positions bottom of Box3 at minY = 0
    const groundNormalized = true;

    if (triangleCount > VAULT_GLB_WARN_TRIS) {
      warnings.push(
        `High poly count (${triangleCount.toLocaleString()} tris > 50,000 mobile warning threshold).`,
      );
    }

    return {
      sourceKind: 'glb',
      sizeMeters,
      groundNormalized,
      forwardAxis: '+Z',
      triangleCount,
      animations,
      bones,
      morphTargets: Array.from(morphSet).slice(0, VAULT_SCAN_MAX_MORPHS),
      nodeNames,
      byteSize,
      warnings,
    };
  } catch {
    warnings.push('Could not decode GLB JSON chunk; using default scan metadata.');
    return defaultMeta;
  }
}

/**
 * Pure-JSON scanner for `assetLibrary.models3d` definitions (zero WebGL context needed).
 */
export function scanPureJsonModel3d(
  modelDef: Record<string, unknown>,
  byteSize = 0,
): Glb3dScanMetadata {
  const meshes = Array.isArray(modelDef.meshes) ? modelDef.meshes : [];
  const actionsObj =
    modelDef.actions && typeof modelDef.actions === 'object' && !Array.isArray(modelDef.actions)
      ? (modelDef.actions as Record<string, unknown>)
      : {};
  const animations = Object.keys(actionsObj).slice(0, 64);
  const nodeNames: string[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let triEstimate = 0;

  for (const rawM of meshes) {
    if (!rawM || typeof rawM !== 'object') continue;
    const m = rawM as Record<string, unknown>;
    if (typeof m.id === 'string' && m.id.trim() && nodeNames.length < VAULT_SCAN_MAX_NODES) {
      nodeNames.push(m.id.trim());
    }
    const geom = typeof m.geometry === 'string' ? m.geometry : 'box';
    if (m.kind !== 'group') {
      triEstimate +=
        geom === 'sphere' || geom === 'capsule' || geom === 'torus'
          ? 256
          : geom === 'cylinder' || geom === 'cone' || geom === 'icosahedron'
            ? 64
            : geom === 'plane'
              ? 2
              : geom === 'lathe' || geom === 'extrude' || geom === 'tube'
                ? 192
                : 12;
    }
    const pos = Array.isArray(m.position) ? m.position : [0, 0, 0];
    const px = Number(pos[0]) || 0;
    const py = Number(pos[1]) || 0;
    const pz = Number(pos[2]) || 0;
    const sz = typeof m.size === 'number' ? m.size : 1;
    const hx = (Number(m.width) || sz) * 0.5;
    const hy = (Number(m.height) || sz) * 0.5;
    const hz = (Number(m.depth) || sz) * 0.5;
    minX = Math.min(minX, px - hx);
    minY = Math.min(minY, py - hy);
    minZ = Math.min(minZ, pz - hz);
    maxX = Math.max(maxX, px + hx);
    maxY = Math.max(maxY, py + hy);
    maxZ = Math.max(maxZ, pz + hz);
  }

  const round3 = (n: number) => Math.round(n * 1000) / 1000;
  const sizeMeters: [number, number, number] =
    Number.isFinite(minX) && Number.isFinite(maxX)
      ? [
          round3(Math.max(0.001, maxX - minX)),
          round3(Math.max(0.001, maxY - minY)),
          round3(Math.max(0.001, maxZ - minZ)),
        ]
      : [1, 1, 1];
  const warnings: string[] = [];
  if (triEstimate > VAULT_GLB_WARN_TRIS) {
    warnings.push(`High estimated poly count (${triEstimate.toLocaleString()} tris).`);
  }
  if (byteSize > VAULT_GLB_WARN_BYTES) {
    warnings.push(`Large model JSON (${(byteSize / (1024 * 1024)).toFixed(1)} MB).`);
  }

  return {
    sourceKind: 'models3d',
    sizeMeters,
    groundNormalized: true,
    forwardAxis: '+Z',
    triangleCount: triEstimate,
    animations,
    bones: [],
    morphTargets: [],
    nodeNames,
    byteSize,
    warnings,
  };
}

async function probeImage2dMetadata(
  blob: Blob,
  mimeType: string,
): Promise<{
  widthPx?: number;
  heightPx?: number;
  aspectRatio?: number;
  hasAlpha?: boolean;
  thumbnailDataUrl?: string;
}> {
  if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof URL === 'undefined') {
    return {
      hasAlpha: mimeType === 'image/png' || mimeType === 'image/webp' || mimeType === 'image/svg+xml',
    };
  }
  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(blob);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    const aspectRatio = h > 0 ? Math.round((w / h) * 1000) / 1000 : undefined;
    let hasAlpha = mimeType === 'image/svg+xml';
    let thumbnailDataUrl: string | undefined;
    if (w > 0 && h > 0) {
      const maxThumb = 96;
      const scale = Math.min(1, maxThumb / Math.max(w, h));
      const tw = Math.max(1, Math.round(w * scale));
      const th = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, tw, th);
        if (mimeType === 'image/png' || mimeType === 'image/webp') {
          try {
            const px = ctx.getImageData(0, 0, tw, th).data;
            for (let i = 3; i < px.length; i += 4) {
              if (px[i] < 250) {
                hasAlpha = true;
                break;
              }
            }
          } catch {
            // ignore tainted canvas
          }
        }
        try {
          thumbnailDataUrl = canvas.toDataURL('image/webp', 0.72);
        } catch {
          try {
            thumbnailDataUrl = canvas.toDataURL('image/png');
          } catch {
            thumbnailDataUrl = undefined;
          }
        }
      }
    }
    return {
      widthPx: w || undefined,
      heightPx: h || undefined,
      aspectRatio,
      hasAlpha,
      thumbnailDataUrl,
    };
  } catch {
    return {
      hasAlpha: mimeType === 'image/png' || mimeType === 'image/webp' || mimeType === 'image/svg+xml',
    };
  } finally {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    }
  }
}

async function probeAudioDurationSec(blob: Blob): Promise<number | undefined> {
  if (typeof document === 'undefined' || typeof Audio === 'undefined' || typeof URL === 'undefined') {
    return undefined;
  }
  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(blob);
    const dur = await new Promise<number | undefined>((resolve) => {
      const audio = new Audio();
      const done = (val?: number) => {
        audio.onloadedmetadata = null;
        audio.onerror = null;
        resolve(val);
      };
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => {
        done(Number.isFinite(audio.duration) ? Math.round(audio.duration * 100) / 100 : undefined);
      };
      audio.onerror = () => done(undefined);
      audio.src = objectUrl;
    });
    return dur;
  } catch {
    return undefined;
  } finally {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    }
  }
}

export interface SmartImportInputEntry {
  path: string;
  mimeType?: string;
  readBytes: () => Promise<ArrayBuffer>;
}

/**
 * Core Smart Bulk Auto-Importer: works with raw File/Zip inputs OR virtual entries (for Node tests).
 * Skips `__MACOSX`, dotfiles, `README`, and unsupported files; auto-routes 2D/audio vs `.glb`/`models3d`;
 * auto-guesses subcategories; runs 3D auto-scan once on upload.
 */
export async function importSmartEntriesToVault(
  entries: SmartImportInputEntry[],
  onProgress?: (progress: CustomAssetVaultBatchProgress) => void,
): Promise<CustomAssetVaultImportSummary> {
  const totalFiles = entries.length;
  let processedFiles = 0;
  let succeededFiles = 0;
  let failedFiles = 0;
  let skippedFiles = 0;
  let charactersImported = 0;
  let propsImported = 0;
  let backgroundsImported = 0;
  let media2dImported = 0;
  let audioImported = 0;
  let assets3dImported = 0;
  const warnings: string[] = [];

  if (totalFiles === 0) {
    return {
      totalFiles: 0,
      succeededFiles: 0,
      failedFiles: 0,
      totalAssetsImported: 0,
      charactersImported: 0,
      propsImported: 0,
      backgroundsImported: 0,
      media2dImported: 0,
      audioImported: 0,
      assets3dImported: 0,
      skippedFiles: 0,
      warnings,
    };
  }

  await hydrateCustomAssetVaultFromDb(true);
  const now = Date.now();
  const batchToSave: CustomAssetVaultItem[] = [];

  const flushBatch = async () => {
    if (batchToSave.length === 0) return;
    const chunk = batchToSave.splice(0, batchToSave.length);
    await putVaultItemsBatchInDb(chunk);
  };

  for (const entry of entries) {
    processedFiles += 1;
    const rawPath = entry.path || '';
    if (shouldSkipSmartImportPath(rawPath)) {
      skippedFiles += 1;
      onProgress?.({
        processedFiles,
        totalFiles,
        percentage: Math.round((processedFiles / totalFiles) * 100),
        message: `Skipping ${rawPath.split('/').pop() || 'file'} (${processedFiles}/${totalFiles})`,
        charactersImported,
        propsImported,
        backgroundsImported,
        media2dImported,
        audioImported,
        assets3dImported,
        skippedFiles,
      });
      continue;
    }

    try {
      const lower = rawPath.toLowerCase();
      const baseName = rawPath.replace(/\\/g, '/').split('/').pop() || rawPath;
      const mimeType = entry.mimeType || mimeFromExt(baseName);
      const buf = await entry.readBytes();
      const byteSize = buf.byteLength;

      if (JSON_EXT_RE.test(lower)) {
        const text = new TextDecoder('utf-8').decode(new Uint8Array(buf));
        const parsed = JSON.parse(text) as Record<string, unknown>;
        // Extract standard 2D/blueprint assets
        const jsonItems = extractCustomAssetsFromParsedJson(parsed, baseName);
        for (const it of jsonItems) {
          const guess = guessVaultClassification(`${rawPath}/${it.category}/${it.id}`, 'image2d');
          it.vaultDomain = '2d';
          it.subCategory =
            it.category === 'characters'
              ? 'characters'
              : it.category === 'backgrounds'
                ? 'backgrounds'
                : guess.subCategory === 'overlays_logos'
                  ? 'overlays_logos'
                  : 'props';
          batchToSave.push(it);
          if (it.category === 'characters') charactersImported += 1;
          else if (it.category === 'backgrounds') backgroundsImported += 1;
          else propsImported += 1;
        }
        // Extract pure-JSON `models3d` definitions into the 3D Assets tab
        const assetLib =
          parsed?.assetLibrary && typeof parsed.assetLibrary === 'object'
            ? (parsed.assetLibrary as Record<string, unknown>)
            : null;
        const models3dMap =
          assetLib?.models3d && typeof assetLib.models3d === 'object' && !Array.isArray(assetLib.models3d)
            ? (assetLib.models3d as Record<string, unknown>)
            : parsed?.models3d && typeof parsed.models3d === 'object' && !Array.isArray(parsed.models3d)
              ? (parsed.models3d as Record<string, unknown>)
              : null;
        if (models3dMap) {
          for (const [modelId, modelVal] of Object.entries(models3dMap)) {
            if (!modelVal || typeof modelVal !== 'object' || Array.isArray(modelVal)) continue;
            const cleanId = normalizeVaultAssetKey(modelId) || fileNameToAssetId(modelId);
            const cls = guessVaultClassification(`${rawPath}/${cleanId}`, 'models3d');
            const modelJsonStr = JSON.stringify(modelVal);
            const scan = scanPureJsonModel3d(modelVal as Record<string, unknown>, modelJsonStr.length);
            if (scan.warnings.length > 0) warnings.push(...scan.warnings);
            batchToSave.push({
              compositeKey: makeTypedVaultCompositeKey('3d', cls.subCategory, cleanId),
              id: cleanId,
              category: cls.legacyCategory,
              vaultDomain: '3d',
              subCategory: cls.subCategory,
              label: cleanId,
              sourceFile: baseName,
              shapeCount: Array.isArray((modelVal as Record<string, unknown>).meshes)
                ? ((modelVal as Record<string, unknown>).meshes as unknown[]).length
                : 0,
              createdAt: now,
              updatedAt: now,
              mimeType: 'application/json',
              byteSize: modelJsonStr.length,
              payload: modelVal as Record<string, unknown>,
              scan3d: scan,
              warnings: scan.warnings.length > 0 ? scan.warnings : undefined,
            });
            assets3dImported += 1;
          }
        }
        succeededFiles += 1;
      } else if (GLB_EXT_RE.test(lower)) {
        const cleanId = fileNameToAssetId(rawPath);
        const cls = guessVaultClassification(rawPath, 'glb');
        const scan = scanGlbBinaryMetadata(buf, byteSize);
        if (scan.warnings.length > 0) {
          warnings.push(...scan.warnings.map((w) => `${baseName}: ${w}`));
        }
        const blob = typeof Blob !== 'undefined' ? new Blob([buf], { type: mimeType }) : undefined;
        batchToSave.push({
          compositeKey: makeTypedVaultCompositeKey('3d', cls.subCategory, cleanId),
          id: cleanId,
          category: cls.legacyCategory,
          vaultDomain: '3d',
          subCategory: cls.subCategory,
          label: cleanId.replace(/[_-]+/g, ' '),
          sourceFile: baseName,
          shapeCount: Math.max(1, scan.nodeNames.length),
          createdAt: now,
          updatedAt: now,
          mimeType,
          byteSize,
          ...(blob ? { binaryBlob: blob } : { binaryArrayBuffer: buf }),
          payload: { sourceKind: 'glb', fileName: baseName, byteSize },
          scan3d: scan,
          warnings: scan.warnings.length > 0 ? scan.warnings : undefined,
        });
        assets3dImported += 1;
        succeededFiles += 1;
      } else if (AUDIO_EXT_RE.test(lower)) {
        const cleanId = fileNameToAssetId(rawPath);
        const blob = typeof Blob !== 'undefined' ? new Blob([buf], { type: mimeType }) : undefined;
        const durationSec = blob ? await probeAudioDurationSec(blob) : undefined;
        batchToSave.push({
          compositeKey: makeTypedVaultCompositeKey('2d', 'audio', cleanId),
          id: cleanId,
          category: 'props',
          vaultDomain: '2d',
          subCategory: 'audio',
          label: cleanId.replace(/[_-]+/g, ' '),
          sourceFile: baseName,
          shapeCount: 1,
          createdAt: now,
          updatedAt: now,
          mimeType,
          byteSize,
          durationSec,
          ...(blob ? { binaryBlob: blob } : { binaryArrayBuffer: buf }),
          payload: { sourceKind: 'audio', fileName: baseName, durationSec },
        });
        audioImported += 1;
        succeededFiles += 1;
      } else if (IMAGE_2D_EXT_RE.test(lower)) {
        const cleanId = fileNameToAssetId(rawPath);
        const cls = guessVaultClassification(rawPath, 'image2d');
        const blob = typeof Blob !== 'undefined' ? new Blob([buf], { type: mimeType }) : undefined;
        const imgMeta = blob ? await probeImage2dMetadata(blob, mimeType) : {};
        batchToSave.push({
          compositeKey: makeTypedVaultCompositeKey(cls.domain, cls.subCategory, cleanId),
          id: cleanId,
          category: cls.legacyCategory,
          vaultDomain: cls.domain,
          subCategory: cls.subCategory,
          label: cleanId.replace(/[_-]+/g, ' '),
          sourceFile: baseName,
          shapeCount: 1,
          createdAt: now,
          updatedAt: now,
          mimeType,
          byteSize,
          ...imgMeta,
          ...(blob ? { binaryBlob: blob } : { binaryArrayBuffer: buf }),
          payload: {
            sourceKind: 'image2d',
            fileName: baseName,
            widthPx: imgMeta.widthPx,
            heightPx: imgMeta.heightPx,
            aspectRatio: imgMeta.aspectRatio,
            hasAlpha: imgMeta.hasAlpha,
          },
        });
        if (cls.domain === '3d') assets3dImported += 1;
        else media2dImported += 1;
        succeededFiles += 1;
      } else {
        skippedFiles += 1;
      }

      if (batchToSave.length >= CUSTOM_ASSET_VAULT_IMPORT_BATCH_SIZE) {
        await flushBatch();
      }
    } catch {
      failedFiles += 1;
    }

    onProgress?.({
      processedFiles,
      totalFiles,
      percentage: Math.round((processedFiles / totalFiles) * 100),
      message: `Importing ${processedFiles}/${totalFiles} assets...`,
      charactersImported,
      propsImported,
      backgroundsImported,
      media2dImported,
      audioImported,
      assets3dImported,
      skippedFiles,
    });

    // Yield to browser main thread so mobile UI paints smoothly
    await new Promise<void>((resolve) => {
      if (typeof window !== 'undefined') window.setTimeout(resolve, 0);
      else resolve();
    });
  }

  await flushBatch();

  return {
    totalFiles,
    succeededFiles,
    failedFiles,
    totalAssetsImported:
      charactersImported +
      propsImported +
      backgroundsImported +
      media2dImported +
      audioImported +
      assets3dImported,
    charactersImported,
    propsImported,
    backgroundsImported,
    media2dImported,
    audioImported,
    assets3dImported,
    skippedFiles,
    warnings: warnings.length > 0 ? warnings : undefined,
  };
}

/**
 * Unzips `.zip` archives and accepts mixed `.json`, `.glb`, `.png`, `.webp`, `.jpg`, `.svg`,
 * `.mp3`, `.wav`, `.ogg`, `.m4a` uploads sequentially via `jszip`.
 */
export async function importSmartArchiveOrFilesToVault(
  fileList: FileList | File[],
  onProgress?: (progress: CustomAssetVaultBatchProgress) => void,
): Promise<CustomAssetVaultImportSummary> {
  const files = Array.from(fileList || []);
  const entries: SmartImportInputEntry[] = [];
  for (const file of files) {
    if (!file) continue;
    if (ZIP_EXT_RE.test(file.name)) {
      try {
        const zipBuf = await file.arrayBuffer();
        const zip = await JSZip.loadAsync(zipBuf);
        zip.forEach((relativePath, zipEntry) => {
          if (zipEntry.dir) return;
          entries.push({
            path: relativePath,
            mimeType: mimeFromExt(relativePath),
            readBytes: () => zipEntry.async('arraybuffer'),
          });
        });
      } catch {
        // skip corrupted zip
      }
    } else {
      entries.push({
        path: file.name,
        mimeType: file.type || mimeFromExt(file.name),
        readBytes: () => file.arrayBuffer(),
      });
    }
  }
  return importSmartEntriesToVault(entries, onProgress);
}

// ---------- Portable Project Bundle (.zip) Export / Import ----------

export function collectReferencedVaultAssetIds(blueprint: unknown): Set<string> {
  const ids = new Set<string>();
  const visit = (node: unknown, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 14) return;
    if (Array.isArray(node)) {
      for (const el of node) visit(el, depth + 1);
      return;
    }
    const rec = node as Record<string, unknown>;
    if (typeof rec.vaultAssetId === 'string' && rec.vaultAssetId.trim()) {
      ids.add(rec.vaultAssetId.trim());
    }
    if (typeof rec.assetRef === 'string' && rec.assetRef.trim()) {
      ids.add(rec.assetRef.trim());
    }
    if (typeof rec.backgroundAssetRef === 'string' && rec.backgroundAssetRef.trim()) {
      ids.add(rec.backgroundAssetRef.trim());
    }
    if (typeof rec.characterId === 'string' && rec.characterId.trim()) {
      ids.add(rec.characterId.trim());
    }
    if (Array.isArray(rec.attachToBone)) {
      for (const att of rec.attachToBone) {
        if (att && typeof att === 'object' && typeof (att as Record<string, unknown>).vaultAssetId === 'string') {
          const aid = String((att as Record<string, unknown>).vaultAssetId).trim();
          if (aid) ids.add(aid);
        }
      }
    }
    for (const v of Object.values(rec)) {
      if (v && typeof v === 'object') visit(v, depth + 1);
    }
  };
  visit(blueprint, 0);
  return ids;
}

export interface PortableBundleExportResult {
  zipBlob: Blob;
  packedAssetCount: number;
  packedAssetIds: string[];
}

/**
 * Exports a portable `.zip` project bundle containing `blueprint.json` + `bundle-manifest.json`
 * + ONLY the Vault assets referenced by the blueprint (empty asset list when Vault is OFF).
 */
export async function exportPortableProjectBundleZip(
  blueprint: unknown,
): Promise<PortableBundleExportResult> {
  const zip = new JSZip();
  zip.file('blueprint.json', JSON.stringify(blueprint, null, 2));

  const packedAssetIds: string[] = [];
  const manifestAssets: Array<Record<string, unknown>> = [];

  if (vaultEnabledState) {
    const refIds = collectReferencedVaultAssetIds(blueprint);
    const seenKeys = new Set<string>();
    for (const refId of refIds) {
      const item = findEnabledVaultItemById(refId);
      if (!item || seenKeys.has(item.compositeKey)) continue;
      seenKeys.add(item.compositeKey);

      const safeFileStem = item.compositeKey.replace(/[^a-z0-9_-]+/gi, '_');
      const { binaryBlob: _omitBlob, binaryArrayBuffer: _omitBuf, ...meta } = item;
      let binaryEntryPath: string | undefined;

      const buf = await getVaultItemArrayBuffer(item.compositeKey);
      if (buf && buf.byteLength > 0) {
        const ext = item.sourceFile.includes('.')
          ? item.sourceFile.slice(item.sourceFile.lastIndexOf('.')).toLowerCase()
          : item.mimeType === 'model/gltf-binary'
            ? '.glb'
            : '.bin';
        binaryEntryPath = `assets/${safeFileStem}${ext}`;
        zip.file(binaryEntryPath, buf);
      }

      manifestAssets.push({
        meta,
        ...(binaryEntryPath ? { binaryEntryPath } : {}),
      });
      packedAssetIds.push(item.id);
    }
  }

  zip.file(
    'bundle-manifest.json',
    JSON.stringify(
      {
        schema: 'omniflow-portable-bundle-v1',
        createdAt: new Date().toISOString(),
        vaultIncluded: vaultEnabledState && manifestAssets.length > 0,
        assets: manifestAssets,
      },
      null,
      2,
    ),
  );

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return {
    zipBlob,
    packedAssetCount: manifestAssets.length,
    packedAssetIds,
  };
}

export interface PortableBundleImportResult {
  blueprint: unknown;
  restoredAssetCount: number;
  restoredAssetIds: string[];
  warnings: string[];
}

export async function importPortableProjectBundleZip(
  zipInput: Blob | ArrayBuffer | Uint8Array,
): Promise<PortableBundleImportResult> {
  const zip = await JSZip.loadAsync(zipInput);
  const warnings: string[] = [];
  const bpFile = zip.file('blueprint.json');
  if (!bpFile) {
    throw new Error('Portable bundle is missing blueprint.json.');
  }
  const blueprint = JSON.parse(await bpFile.async('text'));

  const manifestFile = zip.file('bundle-manifest.json');
  const restoredItems: CustomAssetVaultItem[] = [];
  if (manifestFile) {
    try {
      const manifest = JSON.parse(await manifestFile.async('text')) as {
        assets?: Array<{ meta?: CustomAssetVaultItem; binaryEntryPath?: string }>;
      };
      if (Array.isArray(manifest.assets)) {
        for (const rec of manifest.assets) {
          if (!rec?.meta || !rec.meta.id) continue;
          const item: CustomAssetVaultItem = { ...rec.meta };
          if (rec.binaryEntryPath) {
            const binFile = zip.file(rec.binaryEntryPath);
            if (binFile) {
              const buf = await binFile.async('arraybuffer');
              if (typeof Blob !== 'undefined') {
                item.binaryBlob = new Blob([buf], {
                  type: item.mimeType || mimeFromExt(rec.binaryEntryPath),
                });
              } else {
                item.binaryArrayBuffer = buf;
              }
            } else {
              warnings.push(`Missing binary "${rec.binaryEntryPath}" for asset "${item.id}".`);
            }
          }
          restoredItems.push(item);
        }
      }
    } catch {
      warnings.push('Could not parse bundle-manifest.json; imported blueprint JSON only.');
    }
  }

  if (restoredItems.length > 0) {
    await upsertCustomAssetVaultItems(restoredItems);
    setCustomAssetVaultEnabled(true);
  }

  return {
    blueprint,
    restoredAssetCount: restoredItems.length,
    restoredAssetIds: restoredItems.map((i) => i.id),
    warnings,
  };
}

