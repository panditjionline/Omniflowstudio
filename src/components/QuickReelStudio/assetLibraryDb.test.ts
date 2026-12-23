import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearAutoDraftSnapshot,
  clearUnusedLibraryCache,
  countRecoverablePersistedClips,
  deleteBrandPreset,
  deleteReusableScene,
  deleteSavedProject,
  duplicateSavedProject,
  estimateQuickReelLibraryStorage,
  formatStorageBytesLabel,
  listBrandPresets,
  listReusableScenes,
  listSavedProjects,
  loadAutoDraftSnapshot,
  QUICK_REEL_DB_NAME,
  renameBrandPreset,
  resetMemoryFallbackForTests,
  saveAutoDraftSnapshot,
  saveBrandPreset,
  saveReelProject,
  saveReusableScene,
  STORE_BRAND_PRESETS,
  STORE_PROJECTS,
  STORE_REUSABLE_SCENES,
  summarizeRestoredProjectAssets,
} from './assetLibraryDb';
import { ReusableSceneTemplate, SavedBrandPreset, SavedReelProject } from './types';

function createMockIndexedDbFactory(options: { throwQuotaOnPut?: boolean } = {}): IDBFactory {
  const stores = new Map<string, Map<string, unknown>>();
  const storeNames = new Set<string>();

  const makeRequest = <T,>(executor: () => T) => {
    const req: Record<string, unknown> = {
      result: undefined as unknown,
      error: null as unknown,
      onsuccess: null as null | (() => void),
      onerror: null as null | (() => void),
    };
    queueMicrotask(() => {
      try {
        req.result = executor();
        if (typeof req.onsuccess === 'function') (req.onsuccess as () => void)();
      } catch (err) {
        req.error = err;
        if (typeof req.onerror === 'function') (req.onerror as () => void)();
      }
    });
    return req;
  };

  const makeDb = () =>
    ({
      name: QUICK_REEL_DB_NAME,
      objectStoreNames: {
        contains: (name: string) => storeNames.has(name),
      },
      createObjectStore: (name: string) => {
        storeNames.add(name);
        if (!stores.has(name)) stores.set(name, new Map());
        return { createIndex: () => {} };
      },
      close: () => {},
      transaction: (storeName: string) => {
        const map = stores.get(storeName) || new Map<string, unknown>();
        stores.set(storeName, map);
        return {
          onabort: null,
          error: null,
          objectStore: () => ({
            getAll: () => makeRequest(() => Array.from(map.values())),
            get: (id: string) => makeRequest(() => map.get(id)),
            put: (val: { id: string }) =>
              makeRequest(() => {
                if (options.throwQuotaOnPut) {
                  const err = new Error('QuotaExceededError: disk full');
                  err.name = 'QuotaExceededError';
                  throw err;
                }
                map.set(val.id, structuredClone(val));
                return val.id;
              }),
            delete: (id: string) =>
              makeRequest(() => {
                map.delete(id);
                return undefined;
              }),
          }),
        };
      },
    }) as unknown as IDBDatabase;

  return {
    open: (_name: string, _version?: number) => {
      const db = makeDb();
      const req: Record<string, unknown> = {
        result: db,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      queueMicrotask(() => {
        if (storeNames.size === 0 && typeof req.onupgradeneeded === 'function') {
          (req.onupgradeneeded as () => void)();
        }
        if (typeof req.onsuccess === 'function') {
          (req.onsuccess as () => void)();
        }
      });
      return req as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;
}

function makeSampleProject(overrides: Partial<SavedReelProject> = {}): SavedReelProject {
  const now = 1_700_000_000_000;
  return {
    id: 'proj_1',
    title: 'Sample Astrology Short',
    createdAt: now,
    updatedAt: now,
    aspectRatio: '9:16',
    resolution: '1080p',
    exportQualityPreset: 'ultra_smooth_1080p60',
    fps: 60,
    defaultFramingMode: 'cover',
    defaultTransition: 'crossfade',
    visualFilter: 'normal',
    vignetteEnabled: false,
    directorPreset: 'balanced_story',
    includeIntroCard: true,
    introTitleText: 'Rashifal Today',
    includeOutroCard: true,
    outroCtaText: 'Subscribe Now',
    voiceoverVolume: 100,
    bgmVolume: 25,
    audioMix: {
      voiceoverStartDelaySec: 0,
      bgmTrimStartSec: 0,
      bgmFadeInEnabled: true,
      bgmFadeOutEnabled: true,
      bgmDuckingEnabled: true,
    },
    watermarkPosition: 'bottom-right',
    watermarkOpacity: 80,
    watermarkSizePercent: 14,
    scriptRawText: 'Line one\nLine two',
    captionStyle: {
      fontSizePx: 30,
      textColor: '#ffffff',
      highlightPill: true,
      verticalPosition: 'bottom',
      animationStyle: 'karaoke',
      visualPreset: 'clean_dark_pill',
    },
    clips: [
      {
        id: 'c1',
        name: 'Hook Intro',
        kind: 'intro_card',
        mimeType: 'text/plain',
        nativeDurationSec: null,
        durationSec: 2.5,
        framingMode: 'cover',
        motionPreset: 'slow_zoom_in',
        transitionToNext: 'crossfade',
        caption: '',
        cardTitle: 'Rashifal Today',
      },
    ],
    ...overrides,
  };
}

test('IndexedDB wrapper creates 3 stores and handles projects CRUD + duplication + auto-draft isolation', async () => {
  const mockIdb = createMockIndexedDbFactory();

  const saved = await saveReelProject(makeSampleProject({ id: 'p_one', title: 'Reel Alpha' }), mockIdb);
  assert.equal(saved.ok, true);
  assert.equal(saved.usingFallbackMemory, false);

  await saveAutoDraftSnapshot(makeSampleProject({ title: 'Draft Temp' }), mockIdb);

  const projectsList = await listSavedProjects(mockIdb);
  assert.equal(projectsList.data.length, 1);
  assert.equal(projectsList.data[0].title, 'Reel Alpha');

  const draftRes = await loadAutoDraftSnapshot(mockIdb);
  assert.ok(draftRes.data);
  assert.equal(draftRes.data?.isAutoDraft, true);

  const dupRes = await duplicateSavedProject('p_one', mockIdb);
  assert.equal(dupRes.ok, true);
  assert.equal(dupRes.data?.title, 'Reel Alpha (Copy)');

  const afterDup = await listSavedProjects(mockIdb);
  assert.equal(afterDup.data.length, 2);

  await deleteSavedProject('p_one', mockIdb);
  await clearAutoDraftSnapshot(mockIdb);
  const afterClearDraft = await loadAutoDraftSnapshot(mockIdb);
  assert.equal(afterClearDraft.data, null);
  const finalProjects = await listSavedProjects(mockIdb);
  assert.equal(finalProjects.data.length, 1);

  assert.equal(STORE_PROJECTS, 'projects');
  assert.equal(STORE_BRAND_PRESETS, 'brandPresets');
  assert.equal(STORE_REUSABLE_SCENES, 'reusableScenes');
});

test('Brand presets and reusable scenes library support save, rename, list, and delete', async () => {
  const mockIdb = createMockIndexedDbFactory();

  const brand: SavedBrandPreset = {
    id: 'b1',
    name: 'Morning Channel Kit',
    createdAt: 100,
    updatedAt: 100,
    logoDataUrl: 'data:image/png;base64,AAAA',
    watermarkPosition: 'top-right',
    watermarkOpacity: 90,
    watermarkSizePercent: 16,
    captionStyle: {
      fontSizePx: 32,
      textColor: '#fde047',
      highlightPill: true,
      verticalPosition: 'bottom',
      animationStyle: 'karaoke',
      visualPreset: 'bold_yellow_hook',
    },
    visualFilter: 'warm_cinematic',
    vignetteEnabled: true,
    includeIntroCard: true,
    introTitleText: 'Daily Update',
    includeOutroCard: true,
    outroCtaText: 'Follow @Channel',
  };

  await saveBrandPreset(brand, mockIdb);
  const renamed = await renameBrandPreset('b1', 'Evening Astro Kit', mockIdb);
  assert.equal(renamed.ok, true);
  assert.equal(renamed.data?.name, 'Evening Astro Kit');

  const brandList = await listBrandPresets(mockIdb);
  assert.equal(brandList.data.length, 1);
  assert.equal(brandList.data[0].watermarkPosition, 'top-right');

  const tpl: ReusableSceneTemplate = {
    id: 's1',
    name: 'Rashifal Hook Card',
    category: 'json_scene',
    createdAt: 200,
    updatedAt: 200,
    clipTemplate: {
      name: 'Rashifal Hook Card',
      kind: 'json_scene',
      mimeType: 'application/json',
      nativeDurationSec: 4,
      durationSec: 4,
      framingMode: 'cover',
      motionPreset: 'none',
      transitionToNext: 'crossfade',
      caption: '',
    },
  };
  await saveReusableScene(tpl, mockIdb);
  const scenes = await listReusableScenes(mockIdb);
  assert.equal(scenes.data.length, 1);
  assert.equal(scenes.data[0].category, 'json_scene');

  await deleteBrandPreset('b1', mockIdb);
  await deleteReusableScene('s1', mockIdb);
  assert.equal((await listBrandPresets(mockIdb)).data.length, 0);
  assert.equal((await listReusableScenes(mockIdb)).data.length, 0);
});

test('Graceful Hinglish fallback handles blocked IndexedDB and QuotaExceededError cleanly without crashing', async () => {
  resetMemoryFallbackForTests();
  const savedMem = await saveReelProject(makeSampleProject({ id: 'mem_1' }), null);
  assert.equal(savedMem.ok, true);
  assert.equal(savedMem.usingFallbackMemory, true);
  assert.ok(savedMem.errorMessage?.includes('IndexedDB'));

  const usageMem = await estimateQuickReelLibraryStorage(null);
  assert.equal(usageMem.usingFallbackMemory, true);
  assert.equal(usageMem.projectCount, 1);
  assert.ok(usageMem.estimatedBytes > 0);

  const quotaDb = createMockIndexedDbFactory({ throwQuotaOnPut: true });
  const quotaRes = await saveReelProject(makeSampleProject({ id: 'quota_1' }), quotaDb);
  assert.equal(quotaRes.ok, false);
  assert.ok(quotaRes.errorMessage?.includes('Clear Unused Cache'));
  resetMemoryFallbackForTests();
});

test('clearUnusedLibraryCache removes auto-draft and updates storage byte label cleanly', async () => {
  const mockIdb = createMockIndexedDbFactory();
  await saveReelProject(makeSampleProject({ id: 'p_keep' }), mockIdb);
  await saveAutoDraftSnapshot(makeSampleProject({ title: 'Huge Unsaved Draft' }), mockIdb);

  const before = await estimateQuickReelLibraryStorage(mockIdb);
  assert.ok(before.estimatedBytes > 200);

  const cleaned = await clearUnusedLibraryCache(mockIdb);
  assert.ok(cleaned.freedBytes > 0);
  assert.ok(cleaned.summary.estimatedBytes < before.estimatedBytes);
  assert.equal(formatStorageBytesLabel(0), '0 KB');
  assert.equal(formatStorageBytesLabel(4.2 * 1024 * 1024), '4.2 MB');
});

test('countRecoverablePersistedClips and summarizeRestoredProjectAssets accurately flag session-only video/audio assets', () => {
  const sample = makeSampleProject({
    voiceoverName: 'narrator.mp3',
    bgmName: 'lofi-beat.mp3',
    clips: [
      ...makeSampleProject().clips,
      {
        id: 'vid_1',
        name: 'clip-video.mp4',
        kind: 'video',
        mimeType: 'video/mp4',
        nativeDurationSec: 5,
        durationSec: 5,
        framingMode: 'cover',
        motionPreset: 'none',
        transitionToNext: 'crossfade',
        caption: '',
      },
      {
        id: 'img_1',
        name: 'photo.jpg',
        kind: 'image',
        mimeType: 'image/jpeg',
        nativeDurationSec: null,
        durationSec: 3,
        framingMode: 'cover',
        motionPreset: 'slow_zoom_in',
        transitionToNext: 'crossfade',
        caption: '',
        mediaDataUrl: 'data:image/jpeg;base64,ABC',
      },
    ],
  });

  const stats = countRecoverablePersistedClips(sample.clips);
  assert.equal(stats.recoverableCount, 2);
  assert.equal(stats.sessionOnlyCount, 1);
  assert.deepEqual(stats.droppedClipNames, ['clip-video.mp4']);

  const summary = summarizeRestoredProjectAssets({
    persistedClips: sample.clips,
    restoredCount: 2,
    voiceoverName: sample.voiceoverName,
    bgmName: sample.bgmName,
  });
  assert.equal(summary.missingAudioNames.length, 2);
  assert.ok(summary.noticeSuffix.includes('1 video/large media clip'));
  assert.ok(summary.noticeSuffix.includes('narrator.mp3'));
  assert.ok(summary.noticeSuffix.includes('lofi-beat.mp3'));
});

