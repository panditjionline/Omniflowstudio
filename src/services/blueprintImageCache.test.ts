import assert from 'node:assert/strict';
import test from 'node:test';
import {
  __resetBlueprintImageCacheForTests,
  beginBlueprintImageFrame,
  DESKTOP_IMAGE_CACHE_BUDGET_BYTES,
  endBlueprintImageFrame,
  estimateDecodedImageBytes,
  getBlueprintImageCacheStats,
  getCachedBlueprintImage,
  MOBILE_IMAGE_CACHE_BUDGET_BYTES,
  pinBlueprintImage,
  releaseUnusedBlueprintImages,
  setBlueprintImageCacheBudgetBytes,
  storeDecodedBlueprintImage,
  unpinBlueprintImage,
} from './blueprintImageCache';
import { BLUEPRINT_CONTRACT_BOUNDS, validateAndAutoFixBlueprint } from './blueprintSchemaValidator';
import { parseAndValidatePresetJson } from './cinemaStyleStore';
import { normalizeBlueprintImageSrc } from './blueprintCinematicFx';
import { saveActiveMp4WorkspaceSnapshot, ACTIVE_SESSION_STORAGE_KEY } from './mp4StudioSessionStore';

function makeMockBitmap(width: number, height: number) {
  let closed = false;
  return {
    width,
    height,
    close() {
      closed = true;
    },
    get isClosed() {
      return closed;
    },
  };
}

test('blueprintImageCache enforces byte-budgeted LRU and calls close() on eviction', () => {
  __resetBlueprintImageCacheForTests();
  assert.equal(MOBILE_IMAGE_CACHE_BUDGET_BYTES, 96 * 1024 * 1024);
  assert.equal(DESKTOP_IMAGE_CACHE_BUDGET_BYTES, 256 * 1024 * 1024);

  // Each 100x100 RGBA image = 40,000 bytes; cap at 90,000 bytes (fits 2 images max)
  setBlueprintImageCacheBudgetBytes(90_000);
  const a = makeMockBitmap(100, 100);
  const b = makeMockBitmap(100, 100);
  const c = makeMockBitmap(100, 100);

  storeDecodedBlueprintImage('img_a', a as unknown as ImageBitmap);
  storeDecodedBlueprintImage('img_b', b as unknown as ImageBitmap);
  // Touch img_a so img_b becomes LRU
  assert.equal(getCachedBlueprintImage('img_a'), a);
  storeDecodedBlueprintImage('img_c', c as unknown as ImageBitmap);

  assert.equal(b.isClosed, true, 'LRU entry img_b should be closed on eviction');
  assert.equal(a.isClosed, false, 'Recently touched img_a should stay alive');
  assert.equal(c.isClosed, false, 'New entry img_c should stay alive');
  assert.equal(getCachedBlueprintImage('img_b'), null);

  const stats = getBlueprintImageCacheStats();
  assert.equal(stats.currentBytes, estimateDecodedImageBytes(100, 100) * 2);
  assert.equal(stats.readyCount, 2);
});

test('blueprintImageCache never evicts pinned or active-frame images mid-draw', () => {
  __resetBlueprintImageCacheForTests();
  setBlueprintImageCacheBudgetBytes(50_000); // fits 1x 100x100 image

  const a = makeMockBitmap(100, 100);
  const b = makeMockBitmap(100, 100);

  storeDecodedBlueprintImage('frame_a', a as unknown as ImageBitmap);
  pinBlueprintImage('frame_a');
  storeDecodedBlueprintImage('frame_b', b as unknown as ImageBitmap);

  assert.equal(a.isClosed, false, 'Pinned entry must not be evicted');
  assert.equal(getCachedBlueprintImage('frame_a'), a);

  unpinBlueprintImage('frame_a');
  beginBlueprintImageFrame();
  // Touch frame_a inside active frame so it is frame-pinned
  getCachedBlueprintImage('frame_a');
  releaseUnusedBlueprintImages(new Set(['other']));
  assert.equal(a.isClosed, false, 'Active-frame entry must not be released mid-draw');
  endBlueprintImageFrame();

  // Now unpinned and outside frame -> budget eviction runs automatically (frame_b is oldest after frame_a was drawn)
  assert.equal(b.isClosed, true, 'Oldest unpinned entry (frame_b) should evict cleanly after frame ends');
  assert.equal(a.isClosed, false, 'Most recently drawn entry (frame_a) should stay alive');
});

test('releaseUnusedBlueprintImages implements rolling window cleanup', () => {
  __resetBlueprintImageCacheForTests();
  setBlueprintImageCacheBudgetBytes(10 * 1024 * 1024);

  const s0 = makeMockBitmap(50, 50);
  const s1 = makeMockBitmap(50, 50);
  const s2 = makeMockBitmap(50, 50);
  const s3 = makeMockBitmap(50, 50);
  storeDecodedBlueprintImage('shot0', s0 as unknown as ImageBitmap);
  storeDecodedBlueprintImage('shot1', s1 as unknown as ImageBitmap);
  storeDecodedBlueprintImage('shot2', s2 as unknown as ImageBitmap);
  storeDecodedBlueprintImage('shot3', s3 as unknown as ImageBitmap);

  // Active shot 2 keeps [prev=1, active=2, next=3], releasing shot0
  const released = releaseUnusedBlueprintImages(new Set(['shot1', 'shot2', 'shot3']));
  assert.equal(released, 1);
  assert.equal(s0.isClosed, true);
  assert.equal(s1.isClosed, false);
  assert.equal(s2.isClosed, false);
  assert.equal(s3.isClosed, false);
});

test('inline JSON media limits raised to 10 MB / 250 entries with warning-only cap and blob/idb support', () => {
  assert.equal(BLUEPRINT_CONTRACT_BOUNDS.maxInlineMediaBytes, 10_485_760);
  assert.equal(BLUEPRINT_CONTRACT_BOUNDS.maxAssetLibraryMedia, 250);

  assert.equal(normalizeBlueprintImageSrc('blob:https://example.com/1234'), 'blob:https://example.com/1234');
  assert.equal(normalizeBlueprintImageSrc('idb://omniflow/hero_bg'), 'idb://omniflow/hero_bg');

  const media: Record<string, string> = {};
  for (let i = 0; i < 255; i++) {
    media[`m_${i}`] = 'https://example.com/a.png';
  }
  media.blobRef = 'blob:https://example.com/asset-1';
  media.idbRef = 'idb://assets/bg-1';

  const raw = JSON.stringify({
    name: 'Large Media Test',
    assetLibrary: { media },
    shots: [{ title: 'S1', durationSec: 2, backgroundShapes: [] }],
  });

  const parsed = parseAndValidatePresetJson(raw);
  assert.equal(parsed.ok, true, `Blueprint should parse cleanly: ${parsed.ok ? '' : parsed.error}`);
  const parsedMedia = (parsed.ok ? parsed.preset.assetLibrary?.media : undefined) || {};
  assert.equal(Object.keys(parsedMedia).length, 257, 'All 257 entries must be preserved (no hard truncation)');
  const blobEntry = parsedMedia.blobRef;
  const idbEntry = parsedMedia.idbRef;
  assert.equal(typeof blobEntry === 'object' ? blobEntry?.url : blobEntry, 'blob:https://example.com/asset-1');
  assert.equal(typeof idbEntry === 'object' ? idbEntry?.url : idbEntry, 'idb://assets/bg-1');
  assert.ok(
    ((parsed.ok ? parsed.preset.importWarnings : undefined) || []).some((w: string) => w.includes('250')),
    'Should emit non-blocking warning when exceeding recommended 250 entries',
  );

  const report = validateAndAutoFixBlueprint(JSON.parse(raw));
  assert.ok(
    report.warnings.some((w) => w.code === 'ASSET_LIBRARY_MEDIA_COUNT_HIGH'),
    'Validator should emit ASSET_LIBRARY_MEDIA_COUNT_HIGH warning',
  );
});

test('saveActiveMp4WorkspaceSnapshot writes IDB fallback pointer when exceeding localStorage safe budget', () => {
  const store = new Map<string, string>();
  const origLocalStorage = (globalThis as Record<string, unknown>).localStorage;
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  try {
    saveActiveMp4WorkspaceSnapshot({
      sessionId: 'sess_large_1',
      updatedAt: Date.now(),
      topicInput: 'Big JSON',
      scriptLength: 'reel_60s',
      aspectRatio: '9:16',
      resolution: '1080p',
      fps: 60,
      visualStyleMode: 'cinematic_2d' as never,
      motionTheme: 'default' as never,
      brand: {} as never,
      bgmMode: 'none' as never,
      smartAutoSelectBgm: false,
      selectedLibraryTrackId: null,
      enableAutoSfx: false,
      enableOutro: false,
      enableLowerThird: false,
      tickerText: '',
      audioPrefs: {} as never,
      storyboardJson: 'x'.repeat(3_600_000),
      elevenLabsSsmlScript: '',
      lastSyncedAudioDurSec: null,
    });
    const rawPointer = store.get(ACTIVE_SESSION_STORAGE_KEY);
    assert.ok(rawPointer, 'Pointer should be written to localStorage');
    const parsedPtr = JSON.parse(rawPointer!);
    assert.equal(parsedPtr.__idbFallback, true);
    assert.equal(parsedPtr.sessionId, 'sess_large_1');
  } finally {
    if (origLocalStorage === undefined) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else {
      (globalThis as Record<string, unknown>).localStorage = origLocalStorage;
    }
  }
});
