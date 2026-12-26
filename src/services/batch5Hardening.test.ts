import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectCriticalMemoryPressure,
  detectSafariOrIosLowMemoryHeuristic,
  detectSilenceSnappedShotDurations,
  estimateBrowserExportMemory,
} from './browserNativeMp4Engine';
import {
  parseAndValidatePresetJson,
  resolveBrandProfileOnBlueprintImport,
} from './cinemaStyleStore';
import {
  findBestBrowserHindiVoice,
  selectBrowserHindiVoiceWithFallback,
} from './ttsService';
import type { CreatorBrandProfile } from '../data/creatorPresets';
import {
  resolveEffectiveBlueprintBrand,
  validateAndRepairStoryboardJson,
  type NormalizedStoryboardDoc,
} from './mp4DirectorService';

// =========================================================================
// 1. iOS / Safari Low-Memory Guard (`browserNativeMp4Engine.ts`)
// =========================================================================

test('Safari/iOS low-memory heuristic triggers when navigator.deviceMemory is undefined on iOS', () => {
  const iosRes = detectSafariOrIosLowMemoryHeuristic({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    deviceMemory: undefined,
    hardwareConcurrency: 6,
    devicePixelRatio: 3,
    screenWidth: 390,
    screenHeight: 844,
  });
  assert.equal(iosRes.isSafariOrIos, true);
  assert.equal(iosRes.isIosDevice, true);
  assert.equal(iosRes.isLowMemoryHeuristic, true);

  const memPressure = detectCriticalMemoryPressure(30, 1080, 1920, {
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    deviceMemory: undefined,
    hardwareConcurrency: 6,
    devicePixelRatio: 3,
    screenWidth: 390,
    screenHeight: 844,
  });
  assert.equal(memPressure.isCritical, true);
});

test('iPadOS desktop-class UA + macOS Safari WebKit heuristic steps 1080p/60fps down to 720p/30fps safely', () => {
  const ipadMem = estimateBrowserExportMemory(
    45,
    1080,
    1920,
    60,
    true,
    undefined,
    {
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
      maxTouchPoints: 5,
      deviceMemory: undefined,
      hardwareConcurrency: 6,
      devicePixelRatio: 2,
      screenWidth: 820,
      screenHeight: 1180,
    },
  );
  assert.equal(ipadMem.memoryGuardActive, true);
  assert.equal(ipadMem.resolutionFallbackApplied, true);
  assert.equal(ipadMem.effectiveResolution, '720p');
  assert.equal(ipadMem.effectiveWidth, 720);
  assert.equal(ipadMem.effectiveHeight, 1280);
  assert.equal(ipadMem.effectiveFps, 60);
  assert.equal(ipadMem.fpsFallbackApplied, false);
  assert.ok(ipadMem.advisory.includes('720p'));
  assert.ok(ipadMem.advisory.includes('60fps'));

  // Desktop Chrome with 8 GB deviceMemory stays at crisp 1080p/60fps
  const desktopChrome = estimateBrowserExportMemory(
    45,
    1080,
    1920,
    60,
    true,
    undefined,
    {
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      deviceMemory: 8,
      hardwareConcurrency: 12,
      devicePixelRatio: 1,
      screenWidth: 1920,
      screenHeight: 1080,
    },
  );
  assert.equal(desktopChrome.resolutionFallbackApplied, false);
  assert.equal(desktopChrome.effectiveWidth, 1080);
  assert.equal(desktopChrome.effectiveHeight, 1920);
  assert.equal(desktopChrome.effectiveFps, 60);
});

// =========================================================================
// 2. >2 MB Inline Media Diagnostic (`cinemaStyleStore.ts`)
// =========================================================================

test('parseAndValidatePresetJson surfaces clear non-blocking warnings naming >2 MB dropped inline media', () => {
  const hugeDataUri = `data:image/png;base64,${'A'.repeat(2_200_000)}`;
  const rawBlueprint = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Oversized Media Test',
    assetLibrary: {
      media: {
        heroBackdrop: { dataUri: hugeDataUri },
        rawBanner: hugeDataUri,
      },
    },
    shots: [
      {
        shotId: 'shot_1',
        durationSec: 4,
        narration: 'Hello world',
        characters: [
          {
            role: 'educator',
            name: 'AcharyaHero',
            spriteUrl: hugeDataUri,
          },
        ],
        backgroundShapes: [
          {
            kind: 'image',
            id: 'giant_crest',
            x: 50,
            y: 50,
            w: 40,
            h: 40,
            src: hugeDataUri,
          },
        ],
      },
    ],
  });

  const parsed = parseAndValidatePresetJson(rawBlueprint);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.ok(parsed.warnings.length >= 4);
  assert.ok(parsed.warnings.some((w) => w.includes('heroBackdrop') && w.includes('2 MB')));
  assert.ok(parsed.warnings.some((w) => w.includes('rawBanner') && w.includes('2 MB')));
  assert.ok(parsed.warnings.some((w) => w.includes('AcharyaHero.spriteUrl') && w.includes('2 MB')));
  assert.ok(parsed.warnings.some((w) => w.includes('giant_crest') && w.includes('2 MB')));
  assert.deepEqual(parsed.preset.importWarnings, parsed.warnings);
  assert.equal(parsed.preset.shots?.[0]?.characters?.[0]?.spriteUrl, undefined);
});

// =========================================================================
// 3. Clean Brand Reset on New Blueprint Import
// =========================================================================

test('resolveBrandProfileOnBlueprintImport clears stale brandName/footerHandle when omitted in new blueprint JSON', () => {
  const previousBrand: CreatorBrandProfile = {
    brandName: 'Old Channel Name',
    logoUrl: 'https://example.com/logo.png',
    websiteCta: '@old_stale_handle',
    placementMode: 'always_on',
    language: 'hindi_devanagari',
    visualPreset: 'vedic_astrology',
    tone: 'calm_spiritual',
    customTone: '',
  };

  // New full blueprint omitting brandName & footerHandle -> resets stale brand text cleanly
  const resetBrand = resolveBrandProfileOnBlueprintImport(
    previousBrand,
    {},
    'general_shorts',
    false,
  );
  assert.equal(resetBrand.brandName, '');
  assert.equal(resetBrand.websiteCta, '');
  assert.equal(resetBrand.visualPreset, 'general_shorts');

  // Explicit new brand fields override cleanly
  const explicitBrand = resolveBrandProfileOnBlueprintImport(
    previousBrand,
    { brandName: 'Fresh Studio', footerHandle: '@fresh_studio' },
    'educational',
    false,
  );
  assert.equal(explicitBrand.brandName, 'Fresh Studio');
  assert.equal(explicitBrand.websiteCta, '@fresh_studio');

  // Style-Only DNA re-style preserves existing channel identity when omitted
  const styleOnlyBrand = resolveBrandProfileOnBlueprintImport(
    previousBrand,
    {},
    'educational',
    true,
  );
  assert.equal(styleOnlyBrand.brandName, 'Old Channel Name');
  assert.equal(styleOnlyBrand.websiteCta, '@old_stale_handle');
});

// =========================================================================
// 4. Silence-Snapped Audio Sync & Male->Female TTS Fallback Polish
// =========================================================================

test('detectSilenceSnappedShotDurations snaps multi-shot cuts to silence valleys in uploaded/extracted AudioBuffer', () => {
  const sampleRate = 8000;
  const durationSec = 6.0;
  const samples = new Float32Array(sampleRate * durationSec);

  // Segment 1 speech: 0.1s..2.2s, Silence valley: 2.2s..2.6s, Segment 2 speech: 2.6s..5.8s
  for (let i = Math.floor(0.1 * sampleRate); i < Math.floor(2.2 * sampleRate); i++) {
    samples[i] = 0.25 * Math.sin(i * 0.08);
  }
  for (let i = Math.floor(2.6 * sampleRate); i < Math.floor(5.8 * sampleRate); i++) {
    samples[i] = 0.25 * Math.sin(i * 0.08);
  }

  const mockBuffer = {
    duration: durationSec,
    sampleRate,
    length: samples.length,
    numberOfChannels: 1,
    getChannelData: () => samples,
  } as unknown as AudioBuffer;

  const doc: NormalizedStoryboardDoc = {
    title: 'Audio Sync Test',
    caption: 'Test',
    visual: 'Test',
    language: 'hindi_devanagari',
    preset: 'general_shorts',
    tone: 'engaging',
    brand: { name: '', logoUrl: '', logo: '', cta: '' },
    houses: [],
    slices: [],
    format: { aspectRatio: '9:16' },
    narration: 'First sentence spoken cleanly. Second longer sentence spoken after pause.',
    elevenlabs_script: 'First. Second.',
    scenes: [
      {
        scene_type: 'cosmic_hook',
        camera_move: 'zoom_in',
        duration_sec: 3.0,
        durationSec: 3.0,
        kicker: 'One',
        caption: 'First sentence',
        narration: 'First sentence spoken cleanly.',
        elevenlabs_script: 'First sentence spoken cleanly.',
        houses: [],
        slices: [],
        accent_keyword: 'wealth',
        title: 'Shot 1',
        visual: 'minimal_studio',
      },
      {
        scene_type: 'cosmic_hook',
        camera_move: 'pan_right',
        duration_sec: 3.0,
        durationSec: 3.0,
        kicker: 'Two',
        caption: 'Second sentence',
        narration: 'Second longer sentence spoken after a natural breath pause.',
        elevenlabs_script: 'Second longer sentence spoken after a natural breath pause.',
        houses: [],
        slices: [],
        accent_keyword: 'wealth',
        title: 'Shot 2',
        visual: 'minimal_studio',
      },
    ],
  };

  const snapped = detectSilenceSnappedShotDurations(mockBuffer, doc);
  assert.ok(snapped && snapped.length === 2);
  const sum = snapped.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - durationSec) < 0.08);
  // First shot cut should land inside or right at the 2.2s..2.6s silence valley
  assert.ok(snapped[0] >= 2.15 && snapped[0] <= 2.65, `expected cut near 2.4s, got ${snapped[0]}`);
});

test('selectBrowserHindiVoiceWithFallback strictly prefers male voices before female fallback & warns cleanly', () => {
  const mockVoice = (name: string, lang: string): SpeechSynthesisVoice =>
    ({
      name,
      lang,
      voiceURI: name,
      default: false,
      localService: true,
    }) as SpeechSynthesisVoice;

  // When a genuine Hindi male voice (e.g., Prabhat / Madhur) is present alongside Google Hindi (female), male MUST win without fallback warning
  const withMale = selectBrowserHindiVoiceWithFallback(
    [
      mockVoice('Google हिन्दी', 'hi-IN'),
      mockVoice('Microsoft Swara Online (Natural) - Hindi (India)', 'hi-IN'),
      mockVoice('Microsoft Madhur Online (Natural) - Hindi (India)', 'hi-IN'),
    ],
    'male',
  );
  assert.equal(withMale.usedMaleToFemaleFallback, false);
  assert.ok(withMale.voice?.name.includes('Madhur'));

  // When ONLY female/neutral voices exist, falls back cleanly AND emits a clear Male->Female fallback warning
  const warnedMessages: string[] = [];
  const origWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    warnedMessages.push(args.map(String).join(' '));
  };
  try {
    const picked = findBestBrowserHindiVoice('male', [
      mockVoice('Google हिन्दी', 'hi-IN'),
      mockVoice('Microsoft Swara Online (Natural) - Hindi (India)', 'hi-IN'),
    ]);
    assert.ok(picked !== null);
    assert.ok(
      warnedMessages.some((m) => m.includes('Male→Female fallback')),
      'expected Male→Female fallback console.warn log',
    );
  } finally {
    console.warn = origWarn;
  }
});

test('Imported blueprint brandName and footerHandle override OmniFlow Studio defaults across parse, validate, and render resolution', () => {
  const defaultBrand: CreatorBrandProfile = {
    brandName: 'OmniFlow Studio',
    logoUrl: '',
    websiteCta: '@omniflowstudio',
    placementMode: 'always_on',
    language: 'hindi_devanagari',
    visualPreset: 'storytelling',
    tone: 'engaging',
    customTone: '',
  };

  // 1. parseAndValidatePresetJson preserves top-level brandName/footerHandle AND nested brand.footerUrl
  const topLevelJson = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Sanatan Test',
    brandName: 'Sanatan Katha TV',
    footerHandle: '@sanatankathatv',
    shots: [
      {
        sceneType: 'cartoon_story',
        title: 'प्रारंभ',
        narration: 'एक सुंदर कहानी की शुरुआत।',
        durationSec: 4,
      },
    ],
  });
  const parsedTop = parseAndValidatePresetJson(topLevelJson);
  assert.equal(parsedTop.ok, true);
  if (parsedTop.ok) {
    assert.equal(parsedTop.preset.brandName, 'Sanatan Katha TV');
    assert.equal(parsedTop.preset.footerHandle, '@sanatankathatv');
    assert.equal(parsedTop.preset.brand?.name, 'Sanatan Katha TV');
    assert.equal(parsedTop.preset.brand?.footerUrl, '@sanatankathatv');
  }

  const nestedJson = JSON.stringify({
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Nested Footer Test',
    brand: {
      name: 'Vedic Wisdom',
      footerUrl: '@vedicwisdom',
    },
    shots: [
      {
        sceneType: 'cartoon_story',
        title: 'Test',
        narration: 'Hello world story shot.',
        durationSec: 4,
      },
    ],
  });
  const parsedNested = parseAndValidatePresetJson(nestedJson);
  assert.equal(parsedNested.ok, true);
  if (parsedNested.ok) {
    assert.equal(parsedNested.preset.brandName, 'Vedic Wisdom');
    assert.equal(parsedNested.preset.footerHandle, '@vedicwisdom');
    assert.equal(parsedNested.preset.brand?.footerUrl, '@vedicwisdom');
  }

  // 2. validateAndRepairStoryboardJson extracts top-level brandName and footerHandle
  const repaired = validateAndRepairStoryboardJson(topLevelJson, defaultBrand);
  assert.equal(repaired.ok, true);
  assert.equal(repaired.normalized.brand.name, 'Sanatan Katha TV');
  assert.equal(repaired.normalized.brand.footerUrl, '@sanatankathatv');
  assert.equal(repaired.normalized.brand.cta, '@sanatankathatv');

  // 3. resolveEffectiveBlueprintBrand prefers imported storyboard brand over default placeholders
  const resolvedRenderBrand = resolveEffectiveBlueprintBrand(defaultBrand, repaired.normalized.brand);
  assert.equal(resolvedRenderBrand.brandName, 'Sanatan Katha TV');
  assert.equal(resolvedRenderBrand.websiteCta, '@sanatankathatv');

  // 4. Only falls back to OmniFlow Studio / @omniflowstudio when BOTH are completely empty or omitted
  const emptyBrand: CreatorBrandProfile = {
    ...defaultBrand,
    brandName: '',
    websiteCta: '',
  };
  const fallbackBrand = resolveEffectiveBlueprintBrand(emptyBrand, {
    name: '',
    logoUrl: '',
    cta: '',
  });
  assert.equal(fallbackBrand.brandName, 'OmniFlow Studio');
  assert.equal(fallbackBrand.websiteCta, '@omniflowstudio');

  // 5. Explicit custom user UI edits still override placeholder storyboard values
  const userEditedBrand: CreatorBrandProfile = {
    ...defaultBrand,
    brandName: 'Custom Edited Brand',
    websiteCta: '@custom_edited',
  };
  const keptEdited = resolveEffectiveBlueprintBrand(userEditedBrand, {
    name: 'OmniFlow Studio',
    logoUrl: '',
    cta: '@omniflowstudio',
  });
  assert.equal(keptEdited.brandName, 'Custom Edited Brand');
  assert.equal(keptEdited.websiteCta, '@custom_edited');
});
