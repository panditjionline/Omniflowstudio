import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAndValidatePresetJson } from './cinemaStyleStore';
import { createAiStrictContract } from './blueprintContractSanitizer';
import {
  coalesceShotBgmMoodSegments,
  resolveShotProceduralBgmMood,
} from './proceduralAudioEngine';
import {
  loadSavedRenderOutputPrefs,
  saveRenderOutputPrefs,
} from './mp4DirectorService';
import { resolveBrowserExportDimensions } from './browserNativeMp4Engine';

test('parseAndValidatePresetJson preserves showNamePill, namePillPosition, 480p resolution, and 24fps', () => {
  const sample = {
    schemaVersion: '4.4',
    presetName: 'Pill & Format Check',
    format: {
      aspectRatio: '4:5',
      resolution: '480p',
      fps: 24,
    },
    shots: [
      {
        shotId: 'shot_1',
        durationSec: 4,
        narration: 'Silence speaks on the silent ghat.',
        characters: [
          {
            characterId: 'sage',
            name: 'Vashistha',
            showNamePill: false,
            namePillPosition: 'hidden',
            x: 0.35,
            y: 0.72,
          },
          {
            characterId: 'disciple',
            name: 'Shishya',
            show_name_pill: true,
            name_pill_position: 'top',
            x: 0.65,
            y: 0.74,
          },
        ],
      },
    ],
  };

  const parsed = parseAndValidatePresetJson(JSON.stringify(sample));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.preset?.format?.aspectRatio, '4:5');
  assert.equal(parsed.preset?.format?.resolution, '480p');
  assert.equal(parsed.preset?.format?.fps, 24);
  assert.ok(
    !parsed.warnings.some((w) => w.includes('Invalid resolution') || w.includes('Invalid fps')),
    `Unexpected format warnings: ${parsed.warnings.join('; ')}`,
  );

  const chars = parsed.preset?.shots?.[0]?.characters ?? [];
  assert.equal(chars[0]?.showNamePill, false);
  assert.equal(chars[0]?.namePillPosition, 'hidden');
  assert.equal(chars[1]?.showNamePill, true);
  assert.equal(chars[1]?.namePillPosition, 'top');
});

test('createAiStrictContract includes showNamePill and namePillPosition in entityFields', () => {
  const contract = createAiStrictContract();
  const fields = contract.studioRigAndPrimitives?.framingAndLayering?.entityFields ?? [];
  assert.ok(fields.includes('hideNamePill'));
  assert.ok(fields.includes('showNamePill'));
  assert.ok(fields.includes('namePillPosition'));
});

test('resolveShotProceduralBgmMood and coalesceShotBgmMoodSegments handle per-shot audioMood switching cleanly', () => {
  assert.equal(resolveShotProceduralBgmMood('serene_flute', 'cinematic_rise'), 'vedic_tanpura');
  assert.equal(resolveShotProceduralBgmMood('epic_war', 'vedic_tanpura'), 'cinematic_rise');
  assert.equal(resolveShotProceduralBgmMood('tense_mystery', 'cinematic_rise'), 'mystery_suspense');
  assert.equal(resolveShotProceduralBgmMood('triumphant', 'vedic_tanpura'), 'cinematic_rise');
  assert.equal(resolveShotProceduralBgmMood('none', 'cinematic_rise'), null);
  assert.equal(resolveShotProceduralBgmMood(undefined, 'corporate_news'), 'corporate_news');

  const spans = coalesceShotBgmMoodSegments(
    [
      { startSec: 0.25, endSec: 4.25, audioMood: 'serene_flute' },
      { startSec: 4.25, endSec: 8.25, audioMood: 'vedic_tanpura' },
      { startSec: 8.25, endSec: 12.25, audioMood: 'epic_war' },
      { startSec: 12.25, endSec: 16.0, audioMood: 'tense_mystery' },
    ],
    18.0,
    'cinematic_rise',
  );

  // First two shots share 'vedic_tanpura' so they merge cleanly into a continuous span from 0s -> 8.25s;
  // final shot extends cleanly to totalDurationSec (18.0s).
  assert.equal(spans.length, 3);
  assert.deepEqual(spans[0], { startSec: 0, endSec: 8.25, mood: 'vedic_tanpura' });
  assert.deepEqual(spans[1], { startSec: 8.25, endSec: 12.25, mood: 'cinematic_rise' });
  assert.deepEqual(spans[2], { startSec: 12.25, endSec: 18.0, mood: 'mystery_suspense' });
});

test('saveRenderOutputPrefs and loadSavedRenderOutputPrefs persist fps, 480p resolution, and aspectRatioLocked', () => {
  const store = new Map<string, string>();
  const prevWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  };

  try {
    saveRenderOutputPrefs({
      aspectRatio: '4:5',
      resolution: '480p',
      fps: 24,
      aspectRatioLocked: true,
    });

    const loaded = loadSavedRenderOutputPrefs();
    assert.equal(loaded.aspectRatio, '4:5');
    assert.equal(loaded.resolution, '480p');
    assert.equal(loaded.fps, 24);
    assert.equal(loaded.aspectRatioLocked, true);

    // Partial save (backwards compatible) preserves existing fps & aspectRatioLocked
    saveRenderOutputPrefs({
      aspectRatio: '1:1',
      resolution: '720p',
    });
    const merged = loadSavedRenderOutputPrefs();
    assert.equal(merged.aspectRatio, '1:1');
    assert.equal(merged.resolution, '720p');
    assert.equal(merged.fps, 24);
    assert.equal(merged.aspectRatioLocked, true);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  }
});

test('resolveBrowserExportDimensions produces consistent dimensions across all ratios, resolutions, and 24/30/60fps', () => {
  const portrait480 = resolveBrowserExportDimensions('9:16', '480p', 24);
  assert.equal(portrait480.width, 480);
  assert.equal(portrait480.height, 848);
  assert.equal(portrait480.fps, 24);

  const igFeed720 = resolveBrowserExportDimensions('4:5', '720p', 30);
  assert.equal(igFeed720.width, 720);
  assert.equal(igFeed720.height, 900);
  assert.equal(igFeed720.fps, 30);

  const square1080 = resolveBrowserExportDimensions('1:1', '1080p', 60);
  assert.equal(square1080.width, 1080);
  assert.equal(square1080.height, 1080);
  assert.equal(square1080.fps, 60);
});
