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
    | BlueprintAssetBackgroundDef;
  mediaDeps?: Record<string, BlueprintAssetMediaEntry>;
}

export interface CustomAssetVaultBatchProgress {
  processedFiles: number;
  totalFiles: number;
  percentage: number;
  message: string;
  charactersImported: number;
  propsImported: number;
  backgroundsImported: number;
}

export interface CustomAssetVaultImportSummary {
  totalFiles: number;
  succeededFiles: number;
  failedFiles: number;
  totalAssetsImported: number;
  charactersImported: number;
  propsImported: number;
  backgroundsImported: number;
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

export async function hydrateCustomAssetVaultFromDb(): Promise<CustomAssetVaultItem[]> {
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
  await hydrateCustomAssetVaultFromDb();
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

  await hydrateCustomAssetVaultFromDb();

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
