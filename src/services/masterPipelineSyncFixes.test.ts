import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BRAND_PROFILE } from '../data/creatorPresets';
import {
  resolveBlueprintAssetLibraryShots,
  sanitizeAndNormalizeBlueprint,
} from './blueprintContractSanitizer';
import {
  buildStoryboardVoiceSpecs,
  buildVoiceSpecsSignature,
  compileTimedStoryboard,
  resolveStoryboardTimelineLeadTrail,
} from './browserNativeMp4Engine';
import {
  buildCurrentStudioPresetFile,
  BUILTIN_CINEMA_STYLES,
  createSampleMasterBlueprintFile,
  parseAndValidatePresetJson,
} from './cinemaStyleStore';
import {
  applyCinemaStyleToStoryboard,
  isStructuredBlueprintStoryboard,
  syncStoryboardAudioDurationsPreservingBlueprint,
} from './customShotRendererEngine';
import { validateAndAutoFixBlueprint } from './blueprintSchemaValidator';
import { validateAndRepairStoryboardJson } from './mp4DirectorService';

test('1. resolveBlueprintAssetLibraryShots expands assetLibrary refs recursively inside splitScreen.panels[]', () => {
  const expanded = resolveBlueprintAssetLibraryShots(
    [
      {
        sceneType: 'custom',
        narration: 'Split screen comparison.',
        splitScreen: {
          layout: 'vertical',
          panels: [
            {
              id: 'left_panel',
              background: 'blank_canvas',
              backgroundAssetRef: 'calm_stage',
              backgroundShapes: [
                { kind: 'image', src: '#/assetLibrary/media/badge_icon', x: 12, y: 12, w: 10, h: 10 },
              ],
              characters: [{ assetRef: 'hero_ref', x: 0.3, y: 0.8 }],
              props: [{ assetRef: 'orb_ref', type: 'custom', x: 0.7, y: 0.5 }],
            },
          ],
        },
      },
    ],
    {
      backgrounds: {
        calm_stage: {
          canvasBaseColor: '#0B1120',
          backgroundShapes: [{ kind: 'circle', cx: 50, cy: 50, r: 22, fill: '#38BDF8' }],
        },
      },
      characters: {
        hero_ref: {
          name: 'Aarav',
          style: 'custom',
          voiceProfile: 'male_deep',
          customShapes: [{ kind: 'circle', partRole: 'head', cx: 0, cy: -50, r: 20, fill: '#F5C7A5' }],
        },
      },
      props: {
        orb_ref: {
          type: 'custom',
          customShapes: [{ kind: 'star', cx: 0, cy: 0, r: 16, fill: '#FDE68A' }],
        },
      },
      media: {
        badge_icon: {
          dataUri: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"></svg>',
        },
      },
    },
  );

  assert.equal(expanded.length, 1);
  const panel = expanded[0].splitScreen?.panels?.[0];
  assert.ok(panel, 'Panel should remain present after resolution');
  assert.equal(panel.canvasBaseColor, '#0B1120');
  assert.ok(
    (panel.backgroundShapes || []).some((s) => s.kind === 'circle' && s.fill === '#38BDF8'),
    'Panel backgroundAssetRef should expand panel backgroundShapes',
  );
  const imgShape = (panel.backgroundShapes || []).find((s) => s.kind === 'image');
  assert.ok(imgShape?.src?.startsWith('data:image/svg+xml'), 'Panel #/assetLibrary/media ref should resolve');
  assert.equal(panel.characters?.[0]?.name, 'Aarav');
  assert.equal(panel.characters?.[0]?.customShapes?.length, 1);
  assert.equal(panel.props?.[0]?.customShapes?.length, 1);
});

test('2. parseAndValidatePresetJson preserves dialogueTurns timing fields, splitScreen layers/backgroundAssetRef, and wide shape bounds', () => {
  const input = {
    schemaVersion: 'omniflow-master-blueprint-v4',
    presetName: 'Sync Preservation Test',
    format: { aspectRatio: '9:16', resolution: '1080p', fps: 60 },
    shots: [
      {
        title: '',
        badge: '',
        sceneType: 'custom',
        background: 'blank_canvas',
        durationSec: 6.5,
        narration: 'पहली पंक्ति। दूसरी पंक्ति।',
        dialogueTurns: [
          {
            speakerId: 'a',
            text: 'पहली पंक्ति।',
            startSec: 0,
            endSec: 3.1,
            startNorm: 0,
            endNorm: 0.48,
            durationSec: 3.1,
          },
          {
            speakerId: 'b',
            text: 'दूसरी पंक्ति।',
            startSec: 3.2,
            endSec: 6.5,
            startNorm: 0.5,
            endNorm: 1.0,
            durationSec: 3.3,
          },
        ],
        backgroundShapes: [
          { kind: 'rounded_rect', x: -145, y: 50, w: 240, h: 18, fill: '#0F172A' },
          { kind: 'circle', cx: 50, cy: 50, r: 140, fill: '#1E293B' },
        ],
        splitScreen: {
          layout: 'horizontal',
          panels: [
            {
              id: 'top',
              background: 'blank_canvas',
              backgroundAssetRef: 'bg_top',
              layers: [{ id: 'l1', shapes: [{ kind: 'rect', x: 50, y: 50, w: 40, h: 20, fill: '#FFF' }] }],
            },
          ],
        },
      },
    ],
  };

  const parsed = parseAndValidatePresetJson(JSON.stringify(input));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const shot = parsed.preset.shots?.[0];
  assert.ok(shot);
  assert.equal(shot.dialogueTurns?.[0]?.startSec, 0);
  assert.equal(shot.dialogueTurns?.[0]?.endSec, 3.1);
  assert.equal(shot.dialogueTurns?.[1]?.startNorm, 0.5);
  assert.equal(shot.dialogueTurns?.[1]?.durationSec, 3.3);
  assert.equal(shot.backgroundShapes?.[0]?.x, -145);
  assert.equal(shot.backgroundShapes?.[0]?.w, 240);
  assert.equal(shot.backgroundShapes?.[1]?.r, 140);
  assert.equal(shot.splitScreen?.panels?.[0]?.backgroundAssetRef, 'bg_top');
  assert.equal(shot.splitScreen?.panels?.[0]?.layers?.length, 1);
});

test('3. validateAndRepairStoryboardJson & applyCinemaStyleToStoryboard preserve explicit empty title/badge, full captionText, blank_canvas, and accentColor', () => {
  const sample = createSampleMasterBlueprintFile();
  const sampleShots = sample.shots || [];
  const docInput = {
    ...sample,
    shots: sampleShots.map((s, idx) =>
      idx === 0
        ? {
            ...s,
            accentColor: '#22C55E',
            captionText: 'यह एक पूर्ण मास्टर ब्लूप्रिंट कैप्शन है जिसे चार शब्दों में नहीं काटा जाना चाहिए।',
          }
        : s,
    ),
  };

  const repaired = validateAndRepairStoryboardJson(JSON.stringify(docInput), DEFAULT_BRAND_PROFILE, {
    aspectRatio: '9:16',
    hasLockedExternalAudio: false,
    autoFixEnabled: true,
  });
  assert.equal(repaired.ok, true);

  const styled = applyCinemaStyleToStoryboard({
    storyboard: repaired.normalized,
    globalStyleId: 'gold_vedic_celestial',
    topicHint: sample.topic,
    preserveShotOverrides: true,
  });

  const s0 = styled.scenes[0];
  assert.equal(s0.title, '', 'Explicit empty shot title must remain empty');
  assert.equal(s0.kicker, '', 'Explicit empty shot badge/kicker must remain empty');
  assert.equal(s0.customAnim?.blueprintShot?.hideTitle, true);
  assert.equal(
    s0.caption,
    'यह एक पूर्ण मास्टर ब्लूप्रिंट कैप्शन है जिसे चार शब्दों में नहीं काटा जाना चाहिए।',
    'Explicit blueprint captionText must not be truncated to 4 words',
  );
  assert.equal(
    s0.customAnim?.blueprintShot?.background,
    'blank_canvas',
    'applyCinemaStyleToStoryboard must not overwrite blank_canvas with dark starfield',
  );
  assert.equal(
    s0.customAnim?.blueprintShot?.accentColor,
    '#22C55E',
    'applyCinemaStyleToStoryboard must preserve explicit shot accentColor',
  );
});

test('4. buildVoiceSpecsSignature invalidates whenever dialogueTurns[].text or autoExtendDuration changes', () => {
  const makeDoc = (turnText: string, autoExtend: boolean) =>
    validateAndRepairStoryboardJson(
      JSON.stringify({
        schemaVersion: 'omniflow-master-blueprint-v4',
        title: 'Dialogue Cache Key Test',
        audio: { autoExtendDuration: autoExtend },
        shots: [
          {
            title: '',
            badge: '',
            sceneType: 'custom',
            background: 'blank_canvas',
            durationSec: 5,
            autoExtendDuration: autoExtend,
            narration: 'स्थिर शीर्षक नरेशन।',
            characters: [{ characterId: 'guide', name: 'Aarav', style: 'custom', voiceProfile: 'male_deep' }],
            dialogueTurns: [{ speakerId: 'guide', text: turnText }],
          },
        ],
      }),
      DEFAULT_BRAND_PROFILE,
    ).normalized;

  const sigA = buildVoiceSpecsSignature(buildStoryboardVoiceSpecs(makeDoc('पहला संवाद।', false)));
  const sigB = buildVoiceSpecsSignature(buildStoryboardVoiceSpecs(makeDoc('बदला हुआ संवाद।', false)));
  const sigC = buildVoiceSpecsSignature(buildStoryboardVoiceSpecs(makeDoc('पहला संवाद।', true)));

  assert.notEqual(sigA, sigB, 'Editing dialogueTurns[].text must change buildVoiceSpecsSignature');
  assert.notEqual(sigA, sigC, 'Toggling autoExtendDuration must change buildVoiceSpecsSignature');
});

test('5. resolveStoryboardTimelineLeadTrail enforces 1:1 Preview & Final Export lead-in/trail-out parity', () => {
  const sample = createSampleMasterBlueprintFile();
  const normalized = validateAndRepairStoryboardJson(JSON.stringify(sample), DEFAULT_BRAND_PROFILE).normalized;

  const lockedCfg = resolveStoryboardTimelineLeadTrail({
    storyboard: normalized,
    hasAudioSelected: true,
    hasActualAudioBufferOrDuration: true,
    isExternalUploadedAudio: false,
    hasExplicitPerShotAudio: true,
  });
  assert.equal(lockedCfg.exactShotDurationsLocked, true);
  assert.equal(lockedCfg.leadInSec, 0);
  assert.equal(lockedCfg.trailOutSec, 0);
  assert.equal(lockedCfg.shouldPreserveAuthoredDurations, false);

  const unlockedDoc = {
    ...normalized,
    audio: { ...normalized.audio, autoExtendDuration: true },
  };
  const autoExtendCfg = resolveStoryboardTimelineLeadTrail({
    storyboard: unlockedDoc,
    hasAudioSelected: true,
    hasActualAudioBufferOrDuration: true,
    isExternalUploadedAudio: false,
    hasExplicitPerShotAudio: false,
  });
  assert.equal(autoExtendCfg.exactShotDurationsLocked, false);
  assert.equal(autoExtendCfg.leadInSec, 0.25);
  assert.equal(autoExtendCfg.trailOutSec, 0.8);
  assert.equal(autoExtendCfg.shouldPreserveAuthoredDurations, true);
});

test('6. isStructuredBlueprintStoryboard distinguishes v4/assetLibrary/blueprintShot docs from plain storyboards', () => {
  const sample = createSampleMasterBlueprintFile();
  const normalizedBlueprint = validateAndRepairStoryboardJson(
    JSON.stringify(sample),
    DEFAULT_BRAND_PROFILE,
  ).normalized;
  assert.equal(isStructuredBlueprintStoryboard(normalizedBlueprint), true);

  const plainDoc = validateAndRepairStoryboardJson(
    JSON.stringify({
      title: 'Plain Script',
      narration: 'Ek gaon me ek kisan rehta tha.',
      scenes: [
        {
          id: 'plain_1',
          sceneType: 'cosmic_hook',
          title: 'Kisan',
          kicker: 'STORY',
          caption: 'Ek gaon me ek kisan rehta tha.',
          duration_sec: 4,
        },
      ],
    }),
    DEFAULT_BRAND_PROFILE,
  ).normalized;
  assert.equal(isStructuredBlueprintStoryboard(plainDoc), false);

  const withAssetLibOnly = {
    ...plainDoc,
    assetLibrary: { props: { lamp: { type: 'custom' as const, customShapes: [] } } },
  };
  assert.equal(isStructuredBlueprintStoryboard(withAssetLibOnly), true);
});

test('7. syncStoryboardAudioDurationsPreservingBlueprint keeps all blueprintShot scenes, characters, props, dialogueTurns, and assetLibrary intact when audio duration differs', () => {
  const rawBlueprint = {
    schemaVersion: 'omniflow-master-blueprint-v4',
    title: 'Dialogue Only Blueprint',
    narration: '',
    assetLibrary: {
      props: {
        golden_lamp: {
          type: 'custom',
          customShapes: [{ kind: 'circle', cx: 0, cy: 0, r: 12, fill: '#FACC15' }],
        },
      },
    },
    shots: [
      {
        title: '',
        badge: '',
        sceneType: 'custom',
        background: 'blank_canvas',
        durationSec: 6,
        characters: [{ characterId: 'hero', name: 'Aarav', style: 'custom', x: 0.3, y: 0.8 }],
        props: [{ assetRef: 'golden_lamp', type: 'custom', x: 0.7, y: 0.6 }],
        dialogueTurns: [
          { speakerId: 'hero', text: 'Namaste', startSec: 0, endSec: 3, durationSec: 3 },
          { speakerId: 'hero', text: 'Chalo chalein', startSec: 3, endSec: 6, durationSec: 3 },
        ],
      },
      {
        title: '',
        badge: '',
        sceneType: 'custom',
        background: 'blank_canvas',
        durationSec: 12,
        characters: [{ characterId: 'hero', name: 'Aarav', style: 'custom', x: 0.5, y: 0.8 }],
        props: [{ assetRef: 'golden_lamp', type: 'custom', x: 0.5, y: 0.5 }],
        dialogueTurns: [{ speakerId: 'hero', text: 'Antim drishya', startSec: 0, endSec: 12 }],
      },
    ],
  };

  const normalized = validateAndRepairStoryboardJson(
    JSON.stringify(rawBlueprint),
    DEFAULT_BRAND_PROFILE,
  ).normalized;

  const res = syncStoryboardAudioDurationsPreservingBlueprint({
    storyboard: normalized,
    audioDurationSec: 9,
    brand: DEFAULT_BRAND_PROFILE,
  });

  assert.equal(res.preservedBlueprint, true);
  assert.equal(res.syncedDoc.scenes.length, 2, 'Exact blueprint shot count must be preserved');
  assert.ok(res.syncedDoc.assetLibrary?.props?.golden_lamp, 'assetLibrary must remain attached');
  const sumDur = Number(res.shotDurationsSec.reduce((acc, d) => acc + d, 0).toFixed(2));
  assert.ok(Math.abs(sumDur - 9) <= 0.05, `Expected durations to sum near 9s, got ${sumDur}`);

  const sc0 = res.syncedDoc.scenes[0];
  const sc1 = res.syncedDoc.scenes[1];
  assert.equal(sc0.customAnim?.blueprintShot?.characters?.[0]?.name, 'Aarav');
  assert.equal(sc0.customAnim?.blueprintShot?.props?.length, 1);
  assert.equal(sc0.customAnim?.blueprintShot?.dialogueTurns?.length, 2);
  assert.equal(sc0.customAnim?.blueprintShot?.durationSec, sc0.duration_sec);
  assert.equal(sc1.customAnim?.blueprintShot?.durationSec, sc1.duration_sec);
  const turn0 = sc0.customAnim?.blueprintShot?.dialogueTurns?.[0] as { endSec?: number } | undefined;
  assert.ok(turn0 && typeof turn0.endSec === 'number' && Math.abs(turn0.endSec - 1.5) <= 0.05);

  // Also test silenceSnappedDurations override on structured blueprint
  const snapped = syncStoryboardAudioDurationsPreservingBlueprint({
    storyboard: normalized,
    audioDurationSec: 10,
    brand: DEFAULT_BRAND_PROFILE,
    silenceSnappedDurations: [4.2, 5.8],
  });
  assert.equal(snapped.preservedBlueprint, true);
  assert.deepEqual(snapped.shotDurationsSec, [4.2, 5.8]);
  assert.equal(snapped.syncedDoc.scenes[0].duration_sec, 4.2);
  assert.equal(snapped.syncedDoc.scenes[1].customAnim?.blueprintShot?.durationSec, 5.8);
});

test('8. syncStoryboardAudioDurationsPreservingBlueprint handles single-shot blueprints and plain non-blueprint fallback', () => {
  const singleShotBlueprint = validateAndRepairStoryboardJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      title: 'Single Shot Blueprint',
      shots: [
        {
          title: '',
          badge: '',
          sceneType: 'custom',
          background: 'blank_canvas',
          durationSec: 15,
          characters: [{ characterId: 'solo', name: 'Meera', style: 'custom', x: 0.5, y: 0.8 }],
        },
      ],
    }),
    DEFAULT_BRAND_PROFILE,
  ).normalized;

  const singleRes = syncStoryboardAudioDurationsPreservingBlueprint({
    storyboard: singleShotBlueprint,
    audioDurationSec: 4.5,
    brand: DEFAULT_BRAND_PROFILE,
  });
  assert.equal(singleRes.preservedBlueprint, true);
  assert.equal(singleRes.syncedDoc.scenes.length, 1);
  assert.deepEqual(singleRes.shotDurationsSec, [4.5]);
  assert.equal(singleRes.syncedDoc.scenes[0].customAnim?.blueprintShot?.characters?.[0]?.name, 'Meera');
  assert.equal(singleRes.syncedDoc.scenes[0].customAnim?.blueprintShot?.durationSec, 4.5);

  const plainDoc = validateAndRepairStoryboardJson(
    JSON.stringify({
      title: 'Plain Narration Video',
      narration: 'Pehla vakya yahan hai. Doosra vakya yahan hai.',
      scenes: [
        {
          id: 'p1',
          sceneType: 'cosmic_hook',
          title: 'Intro',
          kicker: 'STORY',
          caption: 'Pehla vakya yahan hai.',
          duration_sec: 4,
        },
      ],
    }),
    DEFAULT_BRAND_PROFILE,
  ).normalized;

  const plainRes = syncStoryboardAudioDurationsPreservingBlueprint({
    storyboard: plainDoc,
    audioDurationSec: 8,
    brand: DEFAULT_BRAND_PROFILE,
  });
  assert.equal(plainRes.preservedBlueprint, false);
  assert.ok(plainRes.syncedDoc.scenes.length >= 1);
});

test('9. Short audio-synced blueprint shot durations (< 1.5s) are never inflated or overwritten during re-validation when hasLockedExternalAudio is true', () => {
  const sample = createSampleMasterBlueprintFile();
  const initial = validateAndRepairStoryboardJson(JSON.stringify(sample), DEFAULT_BRAND_PROFILE, {
    aspectRatio: '9:16',
    hasLockedExternalAudio: true,
    autoFixEnabled: true,
  }).normalized;

  const synced = syncStoryboardAudioDurationsPreservingBlueprint({
    storyboard: initial,
    audioDurationSec: 4.0,
    brand: DEFAULT_BRAND_PROFILE,
  });
  assert.equal(synced.preservedBlueprint, true);
  assert.equal(synced.syncedDoc.scenes.length, 3);
  assert.deepEqual(synced.shotDurationsSec, [1.58, 1.16, 1.26]);

  const serialized = JSON.stringify(synced.syncedDoc);
  const revalidated = validateAndRepairStoryboardJson(serialized, DEFAULT_BRAND_PROFILE, {
    aspectRatio: '9:16',
    hasLockedExternalAudio: true,
    autoFixEnabled: true,
  });
  const finalDurs = revalidated.normalized.scenes.map((s) => s.duration_sec);
  const finalSum = Number(finalDurs.reduce((acc, d) => acc + d, 0).toFixed(2));
  assert.deepEqual(finalDurs, [1.58, 1.16, 1.26], 'Locked synced shot durations must stay exact');
  assert.ok(Math.abs(finalSum - 4.0) <= 0.02, `Expected total 4.0s, got ${finalSum}s`);

  const schemaCheck = validateAndAutoFixBlueprint(serialized, {
    refreshContract: false,
    stripLegacyBloatHeaders: false,
    hasLockedExternalAudio: true,
  });
  const clampFixes = schemaCheck.autoFixes.filter((f) => f.code === 'DURATION_CLAMPED');
  const shortWarnings = schemaCheck.warnings.filter((w) => w.code === 'SHOT_DURATION_SHORT');
  assert.equal(clampFixes.length, 0, 'Locked audio shots must not trigger DURATION_CLAMPED');
  assert.equal(shortWarnings.length, 0, 'Locked audio shots must not trigger SHOT_DURATION_SHORT');
});

test('10. parseAndValidatePresetJson keeps silent visual-only shots and skips truly empty shots', () => {
  const res = parseAndValidatePresetJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      presetName: 'Silent Bumper Test',
      shots: [
        {
          sceneType: 'custom',
          background: 'blank_canvas',
          durationSec: 2.0,
          narration: '',
          characters: [{ characterId: 'hero', name: 'Aarav', style: 'custom', x: 0.5, y: 0.8 }],
        },
        {
          sceneType: 'custom',
          background: 'blank_canvas',
          durationSec: 1.5,
          narration: 'Namaste doston.',
        },
        {
          durationSec: 2.0,
          narration: '',
        },
      ],
    }),
  );
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.preset.shots?.length, 2, 'Silent visual shot must survive while truly empty shot is skipped');
  assert.equal(res.preset.shots?.[0].characters?.[0]?.name, 'Aarav');
  assert.equal(res.preset.shots?.[0].narration, '');
  assert.equal(res.preset.shots?.[1].narration, 'Namaste doston.');
});

test('11. Explicit short fast-cut shot durations (< 1.5s) are preserved through parseAndValidatePresetJson and sanitizeAndNormalizeBlueprint', () => {
  const res = parseAndValidatePresetJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      presetName: 'Fast Cut Montage',
      shots: [
        { sceneType: 'custom', background: 'blank_canvas', durationSec: 0.8, narration: 'Cut ek.' },
        { sceneType: 'custom', background: 'blank_canvas', durationSec: 1.0, narration: 'Cut do.' },
      ],
    }),
  );
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.preset.shots?.[0].durationSec, 0.8);
  assert.equal(res.preset.shots?.[1].durationSec, 1.0);
  assert.ok(
    res.warnings.some((w) => w.includes('short explicit durationSec=0.8s')),
    'Should warn about short fast-cut duration without inflating it',
  );

  const normalized = validateAndRepairStoryboardJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      title: 'Fast Cut',
      shots: [
        { sceneType: 'custom', background: 'blank_canvas', durationSec: 0.8, narration: 'Cut ek.' },
        { sceneType: 'custom', background: 'blank_canvas', durationSec: 1.0, narration: 'Cut do.' },
      ],
    }),
    DEFAULT_BRAND_PROFILE,
    { hasLockedExternalAudio: false, autoFixEnabled: true },
  ).normalized;
  const sanitized = sanitizeAndNormalizeBlueprint(normalized, {
    hasLockedExternalAudio: false,
    enabled: true,
  }).normalized;
  assert.equal(sanitized.scenes[0].duration_sec, 0.8);
  assert.equal(sanitized.scenes[1].duration_sec, 1.0);
  assert.equal(sanitized.scenes[0].customAnim?.blueprintShot?.durationSec, 0.8);

  const schemaCheck = validateAndAutoFixBlueprint(JSON.stringify(sanitized), {
    refreshContract: false,
    stripLegacyBloatHeaders: false,
    hasLockedExternalAudio: false,
  });
  assert.equal(
    schemaCheck.autoFixes.filter((f) => f.code === 'DURATION_CLAMPED').length,
    0,
    'Auto-Fix validator must not clamp explicit 0.8s/1.0s fast-cut shots to 1.5s',
  );
});

test('12. parseAndValidatePresetJson forwards root brandBadge, footerHandleConfig, and audio.autoExtendDuration', () => {
  const res = parseAndValidatePresetJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      presetName: 'HUD Config Test',
      brandBadge: { show: false, x: 0.12, y: 0.08 },
      footerHandleConfig: { show: true, x: 0.5, y: 0.94 },
      audio: { voiceMode: 'hi_madhur_male', bgmEnabled: true, autoExtendDuration: true },
      shots: [
        {
          sceneType: 'custom',
          background: 'blank_canvas',
          durationSec: 4,
          narration: 'Root HUD inherited.',
        },
        {
          sceneType: 'custom',
          background: 'blank_canvas',
          durationSec: 4,
          narration: 'Per-shot HUD override.',
          brandBadge: { show: true, x: 0.8, y: 0.1 },
          autoExtendDuration: false,
        },
      ],
    }),
  );
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.deepEqual(res.preset.brandBadge, { show: false, x: 0.12, y: 0.08 });
  assert.deepEqual(res.preset.footerHandleConfig, { show: true, x: 0.5, y: 0.94 });
  assert.equal(res.preset.audio.autoExtendDuration, true);
  assert.deepEqual(res.preset.shots?.[0].brandBadge, { show: false, x: 0.12, y: 0.08 });
  assert.deepEqual(res.preset.shots?.[0].footerHandleConfig, { show: true, x: 0.5, y: 0.94 });
  assert.deepEqual(res.preset.shots?.[1].brandBadge, { show: true, x: 0.8, y: 0.1 });
  assert.equal(res.preset.shots?.[1].autoExtendDuration, false);
});

test('13. compileTimedStoryboard never inflates uploaded external audio past actual length when a shot has 8+ dialogueTurns', () => {
  const manyTurns = Array.from({ length: 10 }, (_, idx) => ({
    speakerId: idx % 2 === 0 ? 'a' : 'b',
    text: `Turn ${idx + 1}`,
  }));
  const doc = validateAndRepairStoryboardJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      title: 'High Turn Uploaded Audio',
      shots: [
        {
          sceneType: 'custom',
          background: 'blank_canvas',
          durationSec: 18,
          dialogueTurns: manyTurns,
        },
      ],
    }),
    DEFAULT_BRAND_PROFILE,
    { hasLockedExternalAudio: true, autoFixEnabled: false },
  ).normalized;

  const uploadedTimeline = compileTimedStoryboard(
    doc,
    6.5,
    undefined,
    0,
    0,
    [6.5],
    0,
    null,
    null,
    false,
    null,
    true,
  );
  assert.equal(uploadedTimeline.totalDurationSec, 6.5, 'Uploaded external audio duration must not inflate to 18s');

  const uploadedContinuousTimeline = compileTimedStoryboard(
    doc,
    6.5,
    undefined,
    0,
    0,
    null,
    0,
    null,
    null,
    false,
    null,
    true,
  );
  assert.equal(
    uploadedContinuousTimeline.totalDurationSec,
    6.5,
    'Continuous uploaded audio must not inflate via hasHighTurnShot',
  );
});

test('14. validateAndRepairStoryboardJson preserves all official BlueprintShotSpec fields on flat shots[]', () => {
  const flatBlueprint = {
    schemaVersion: 'omniflow-master-blueprint-v4',
    title: 'Full Feature Flat Shots',
    shots: [
      {
        sceneType: 'custom',
        background: 'blank_canvas',
        durationSec: 4.5,
        narration: 'Har ek cinematic feature preserve hona chahiye.',
        ambientEffect: 'rain',
        sfx: 'thunder',
        sfxVolume: 0.72,
        particleEmitters: [
          { id: 'rain_sparks', x: 0.5, y: 0.3, width: 0.8, height: 0.2, shape: 'spark', count: 14, layer: 'foreground' },
        ],
        depthOfField: true,
        motionBlur: 0.35,
        tiltDeg: 4.5,
        holdEndSec: 0.4,
        hideHud: true,
        hideCaption: false,
        captionX: 0.5,
        captionY: 0.82,
        captionWidth: 0.86,
        captionAlign: 'center',
        captionVariant: 'neon_pill',
        captionBgColor: '#0F172A',
        captionTextColor: '#F8FAFC',
        captionHighlightColor: '#F59E0B',
        captionBorderColor: '#38BDF8',
        captionBorderRadius: 16,
        captionFontSize: 22,
        captionAutoShrink: true,
        cardStyle: { bgColor: '#111827', borderColor: '#38BDF8', borderWidth: 2 },
        fontFamily: 'Plus Jakarta Sans',
        fontWeight: 'bold',
        lightingMood: 'dramatic_night',
        rimLightIntensity: 0.65,
        shadowOpacity: 0.5,
        depthHaze: 0.25,
        easing: 'ease_in_out',
        focusTarget: 'hero',
        speaker: 'male',
        speakerGender: 'male',
        voicePitch: 0.96,
        voiceRate: 1.05,
        isNarrator: true,
        items: ['Step 1', 'Step 2'],
        leftLabel: 'Before',
        leftText: 'Slow',
        rightLabel: 'After',
        rightText: 'Fast',
        highlightCallout: 'Pro Tip',
      },
    ],
  };

  const normalized = validateAndRepairStoryboardJson(
    JSON.stringify(flatBlueprint),
    DEFAULT_BRAND_PROFILE,
  ).normalized;
  const bp = normalized.scenes[0].customAnim?.blueprintShot;
  assert.ok(bp, 'Expected blueprintShot to be assembled from flat shots[]');
  assert.equal(bp?.ambientEffect, 'rain');
  assert.equal(bp?.sfx, 'thunder');
  assert.equal(bp?.sfxCue, 'thunder');
  assert.equal(bp?.sfxVolume, 0.72);
  assert.equal(bp?.particleEmitters?.length, 1);
  assert.equal(bp?.depthOfField, true);
  assert.equal(bp?.motionBlur, 0.35);
  assert.equal(bp?.tiltDeg, 4.5);
  assert.equal(bp?.holdEndSec, 0.4);
  assert.equal(bp?.hideHud, true);
  assert.equal(bp?.hideCaption, false);
  assert.equal(bp?.captionX, 0.5);
  assert.equal(bp?.captionY, 0.82);
  assert.equal(bp?.captionWidth, 0.86);
  assert.equal(bp?.captionAlign, 'center');
  assert.equal(bp?.captionVariant, 'neon_pill');
  assert.equal(bp?.captionBgColor, '#0F172A');
  assert.equal(bp?.captionTextColor, '#F8FAFC');
  assert.equal(bp?.captionHighlightColor, '#F59E0B');
  assert.equal(bp?.captionBorderColor, '#38BDF8');
  assert.equal(bp?.captionBorderRadius, 16);
  assert.equal(bp?.captionFontSize, 22);
  assert.equal(bp?.captionAutoShrink, true);
  assert.deepEqual(bp?.cardStyle, { bgColor: '#111827', borderColor: '#38BDF8', borderWidth: 2 });
  assert.equal(bp?.fontFamily, 'Plus Jakarta Sans');
  assert.equal(bp?.fontWeight, 'bold');
  assert.equal(bp?.lightingMood, 'dramatic_night');
  assert.equal(bp?.rimLightIntensity, 0.65);
  assert.equal(bp?.shadowOpacity, 0.5);
  assert.equal(bp?.depthHaze, 0.25);
  assert.equal(bp?.easing, 'ease_in_out');
  assert.equal(bp?.focusTarget, 'hero');
  assert.equal(bp?.speaker, 'male');
  assert.equal(bp?.speakerGender, 'male');
  assert.equal(bp?.voicePitch, 0.96);
  assert.equal(bp?.voiceRate, 1.05);
  assert.equal(bp?.isNarrator, true);
  assert.deepEqual(bp?.items, ['Step 1', 'Step 2']);
  assert.equal(bp?.leftLabel, 'Before');
  assert.equal(bp?.leftText, 'Slow');
  assert.equal(bp?.rightLabel, 'After');
  assert.equal(bp?.rightText, 'Fast');
  assert.equal(bp?.highlightCallout, 'Pro Tip');
});

test('15. Intentional silent visual-only blueprint shots never receive fake "Scene 1" narration or captions', () => {
  const normalized = validateAndRepairStoryboardJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      title: 'Silent Bumper',
      shots: [
        {
          sceneType: 'custom',
          background: 'blank_canvas',
          durationSec: 2.0,
          narration: '',
          characters: [{ characterId: 'hero', name: 'Aarav', style: 'custom', x: 0.5, y: 0.8 }],
        },
        {
          sceneType: 'custom',
          background: 'blank_canvas',
          durationSec: 3.0,
          narration: 'Ab kahani shuru hoti hai.',
        },
      ],
    }),
    DEFAULT_BRAND_PROFILE,
  ).normalized;

  assert.equal(normalized.scenes[0].narration, '');
  assert.equal(normalized.scenes[0].caption, '');
  assert.equal(normalized.scenes[0].kicker, '');
  assert.equal(normalized.scenes[0].title, '');
  assert.equal(normalized.scenes[0].elevenlabs_script, '');
  assert.equal(normalized.scenes[0].customAnim?.blueprintShot?.narration, '');

  const sanitized = sanitizeAndNormalizeBlueprint(normalized, { enabled: true }).normalized;
  assert.equal(sanitized.scenes[0].narration, '');
  assert.equal(sanitized.scenes[0].caption, '');
  assert.equal(sanitized.scenes[0].elevenlabs_script, '');
  assert.equal(sanitized.scenes[1].narration, 'Ab kahani shuru hoti hai.');
});

test('16. _aiBuilderContract unifies durationSec min to 0.5 and fixes minimalExample ground rect anchor', () => {
  const sample = createSampleMasterBlueprintFile();
  const contract = sample._aiBuilderContract;
  assert.ok(contract, 'Sample blueprint must expose _aiBuilderContract');
  assert.equal(contract?.ranges.durationSec[0], 0.5);
  const minimalShapes = (contract?.minimalExample.backgroundShapes ?? []) as Array<{
    kind?: string;
    anchor?: string;
    x?: number;
    y?: number;
  }>;
  const bgRect = minimalShapes.find((s) => s.kind === 'rect');
  assert.ok(bgRect, 'minimalExample should contain a ground rect');
  assert.equal(bgRect?.anchor, 'center');
  assert.equal(bgRect?.x, 50);
  assert.equal(bgRect?.y, 89);
});

test('17. parseAndValidatePresetJson preserves non-empty items and comparison fields on sceneType "custom"', () => {
  const res = parseAndValidatePresetJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      presetName: 'Custom Card Fields',
      shots: [
        {
          sceneType: 'custom',
          background: 'blank_canvas',
          durationSec: 4,
          narration: 'Comparison with custom sceneType.',
          items: ['One', 'Two'],
          leftLabel: 'Old',
          leftText: 'Manual',
          rightLabel: 'New',
          rightText: 'Automated',
        },
        {
          sceneType: 'custom',
          background: 'blank_canvas',
          durationSec: 3,
          narration: 'Empty arrays remain stripped.',
          items: [],
          leftLabel: '   ',
        },
      ],
    }),
  );
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.deepEqual(res.preset.shots?.[0].items, ['One', 'Two']);
  assert.equal(res.preset.shots?.[0].leftLabel, 'Old');
  assert.equal(res.preset.shots?.[0].leftText, 'Manual');
  assert.equal(res.preset.shots?.[0].rightLabel, 'New');
  assert.equal(res.preset.shots?.[0].rightText, 'Automated');
  assert.equal(res.preset.shots?.[1].items, undefined);
  assert.equal(res.preset.shots?.[1].leftLabel, undefined);
});

test('18. parseAndValidatePresetJson auto-aligns stale Hindi voiceMode for English/Marathi blueprints while keeping Hinglish safe', () => {
  const enRes = parseAndValidatePresetJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      presetName: 'English AI Edit',
      language: 'en',
      audio: { voiceMode: 'hi_dialogue_swara_madhur', bgmEnabled: true },
      shots: [{ sceneType: 'custom', background: 'blank_canvas', durationSec: 4, narration: 'Discipline beats motivation every single morning.' }],
    }),
  );
  assert.equal(enRes.ok, true);
  if (!enRes.ok) return;
  assert.equal(enRes.preset.audio.voiceMode, 'en_neerja_india');
  assert.ok(enRes.warnings.some((w) => w.includes('en_neerja_india')));

  const mrRes = parseAndValidatePresetJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      presetName: 'Marathi AI Edit',
      language: 'mr',
      audio: { voiceMode: 'hi_madhur_male', bgmEnabled: true },
      shots: [{ sceneType: 'custom', background: 'blank_canvas', durationSec: 4, narration: 'आज आपण नवीन सुरुवात करत आहोत.' }],
    }),
  );
  assert.equal(mrRes.ok, true);
  if (!mrRes.ok) return;
  assert.equal(mrRes.preset.audio.voiceMode, 'mr_marathi');

  const hinglishRes = parseAndValidatePresetJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      presetName: 'Hinglish Edit',
      audio: { voiceMode: 'hi_dialogue_swara_madhur', bgmEnabled: true },
      shots: [{ sceneType: 'custom', background: 'blank_canvas', durationSec: 4, narration: 'Aaj hum dekhenge ki sahi disha kyu zaroori hai.' }],
    }),
  );
  assert.equal(hinglishRes.ok, true);
  if (!hinglishRes.ok) return;
  assert.equal(hinglishRes.preset.audio.voiceMode, 'hi_dialogue_swara_madhur');

  // Raw JSON Paste parity through validateAndRepairStoryboardJson
  const rawEn = validateAndRepairStoryboardJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      title: 'Raw Paste English',
      language: 'en',
      audio: { voiceMode: 'hi_dialogue_swara_madhur', bgmEnabled: true },
      shots: [{ sceneType: 'custom', background: 'blank_canvas', durationSec: 4, narration: 'Discipline beats motivation every single morning.' }],
    }),
    DEFAULT_BRAND_PROFILE,
  ).normalized;
  assert.equal(rawEn.audio?.voiceMode, 'en_neerja_india');
});

test('19. createSampleMasterBlueprintFile keeps Shot #1 emblem clear of top-right HUD and Shot #3 badges in a 2x2 grid', () => {
  const sample = createSampleMasterBlueprintFile();
  const shot1Shapes = sample.shots?.[0]?.backgroundShapes || [];
  const emblem = shot1Shapes.find((s) => s.kind === 'image') as { x?: number; y?: number } | undefined;
  assert.ok(emblem, 'Shot #1 should retain its emblem');
  assert.ok((emblem?.x ?? 100) <= 25, `Expected emblem away from top-right HUD, got x=${emblem?.x}`);

  const shot3Shapes = sample.shots?.[2]?.backgroundShapes || [];
  const badges = shot3Shapes.filter((s) => s.kind === 'badge') as Array<{ x?: number; y?: number }>;
  assert.equal(badges.length, 4);
  const distinctY = new Set(badges.map((b) => b.y));
  assert.equal(distinctY.size, 2, 'Shot #3 badges should be arranged in a spacious 2x2 grid (2 rows)');
});

test('20. ISO language codes normalize cleanly without unknown-language warnings, and silent visual-only shots do not trigger EMPTY_SHOT_NARRATION', () => {
  const isoCases: Array<[string, string]> = [
    ['en', 'english'],
    ['hi', 'hindi_devanagari'],
    ['mr', 'marathi'],
    ['gu', 'gujarati'],
    ['bn', 'bengali'],
  ];
  for (const [iso, expected] of isoCases) {
    const res = validateAndRepairStoryboardJson(
      JSON.stringify({
        schemaVersion: 'omniflow-master-blueprint-v4',
        title: `ISO ${iso}`,
        language: iso,
        shots: [{ sceneType: 'custom', background: 'blank_canvas', durationSec: 3, narration: 'Test shot.' }],
      }),
      DEFAULT_BRAND_PROFILE,
    );
    assert.equal(res.normalized.language, expected, `Expected "${iso}" to map to "${expected}"`);
    assert.ok(
      !res.repairs.some((r) => r.includes('Unknown JSON language')),
      `Should not warn about Unknown JSON language for "${iso}"`,
    );
  }

  const validatorCheck = validateAndAutoFixBlueprint(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      title: 'Silent vs Truly Empty',
      shots: [
        {
          sceneType: 'custom',
          background: 'blank_canvas',
          durationSec: 2,
          narration: '',
          characters: [{ characterId: 'hero', name: 'Aarav', style: 'custom', x: 0.5, y: 0.8 }],
        },
        {
          sceneType: 'custom',
          durationSec: 2,
          narration: '',
        },
      ],
    }),
    { refreshContract: false, stripLegacyBloatHeaders: false },
  );
  const emptyWarnings = validatorCheck.warnings.filter((w) => w.code === 'EMPTY_SHOT_NARRATION');
  assert.equal(emptyWarnings.length, 1, 'Only truly empty shot (no text & no visuals) should trigger EMPTY_SHOT_NARRATION');
  assert.ok(emptyWarnings[0].message.includes('Shot #2'));
});

test('21. Regional male neural voices (en_prabhat_male, mr_manohar_male, gu_niranjan_male, bn_bashkar_male) are supported end-to-end', () => {
  const sample = createSampleMasterBlueprintFile();
  const voiceModes = sample._aiBuilderContract?.enums.voiceModes || [];
  const maleRegionalIds = [
    'en_prabhat_male',
    'mr_manohar_male',
    'gu_niranjan_male',
    'bn_bashkar_male',
  ] as const;

  for (const voiceId of maleRegionalIds) {
    assert.ok(voiceModes.includes(voiceId), `Expected ${voiceId} in _aiBuilderContract.enums.voiceModes`);
    const parsed = parseAndValidatePresetJson(
      JSON.stringify({
        schemaVersion: 'omniflow-master-blueprint-v4',
        presetName: `Voice ${voiceId}`,
        audio: { voiceMode: voiceId, bgmEnabled: false },
        shots: [{ sceneType: 'custom', background: 'blank_canvas', durationSec: 3, narration: 'Voice check.' }],
      }),
    );
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.preset.audio.voiceMode, voiceId);
      assert.equal(parsed.preset.audio.bgmEnabled, false);
    }
  }
});

test('22. validateAndRepairStoryboardJson preserves root audio.cinemaSfx and renderMode for Raw JSON Apply parity', () => {
  const res = validateAndRepairStoryboardJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      title: 'FX Parity Test',
      renderMode: 'volumetric_25d',
      audio: { bgmEnabled: true, bgmMode: 'cinematic_rise', cinemaSfx: false },
      shots: [{ sceneType: 'custom', background: 'blank_canvas', durationSec: 3, narration: 'Testing FX parity.' }],
    }),
    DEFAULT_BRAND_PROFILE,
  ).normalized;

  assert.equal(res.renderMode, 'volumetric_25d');
  assert.equal(res.audio?.cinemaSfx, false);
  assert.equal(res.audio?.bgmMode, 'cinematic_rise');
});

test('23. buildCurrentStudioPresetFile round-trips language, root brandBadge/footerHandleConfig, and extra audio flags', () => {
  const baseStoryboard = validateAndRepairStoryboardJson(
    JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v4',
      title: 'Round Trip Blueprint',
      language: 'en',
      brandBadge: { show: false, x: 18, y: 8 },
      footerHandleConfig: { show: true, x: 50, y: 95 },
      audio: {
        bgmEnabled: true,
        bgmMode: 'cinematic_rise',
        bgmStartSec: 4.5,
        autoExtendDuration: true,
        voiceMode: 'en_prabhat_male',
        voiceId: 'custom_voice_id_123',
        extractedSourceMode: 'raw_voiceover',
        cinemaSfx: false,
      },
      shots: [
        {
          sceneType: 'custom',
          background: 'blank_canvas',
          durationSec: 3.2,
          narration: 'Hello world round trip test.',
        },
      ],
    }),
    DEFAULT_BRAND_PROFILE,
  ).normalized;

  const exported = buildCurrentStudioPresetFile({
    presetName: 'Round Trip Blueprint',
    topic: 'Round Trip Blueprint',
    brandName: 'TestBrand',
    footerHandle: '@testbrand',
    voiceMode: 'en_prabhat_male',
    bgmMode: 'cinematic_rise',
    bgmEnabled: true,
    cinemaSfx: false,
    style: BUILTIN_CINEMA_STYLES[1],
    isStyleLocked: false,
    aspectRatio: '16:9',
    resolution: '720p',
    fps: 30,
    rich2dSceneEngineEnabled: false,
    renderMode: 'volumetric_25d',
    storyboard: baseStoryboard,
    includeShots: true,
  });

  assert.equal(exported.language, 'english');
  assert.deepEqual(exported.brandBadge, { show: false, x: 18, y: 8 });
  assert.deepEqual(exported.footerHandleConfig, { show: true, x: 50, y: 95 });
  assert.equal(exported.audio.bgmStartSec, 4.5);
  assert.equal(exported.audio.autoExtendDuration, true);
  assert.equal(exported.audio.voiceId, 'custom_voice_id_123');
  assert.equal(exported.audio.extractedSourceMode, 'raw_voiceover');
  assert.equal(exported.rich2dSceneEngineEnabled, false);

  const reimported = parseAndValidatePresetJson(JSON.stringify(exported));
  assert.equal(reimported.ok, true);
  if (reimported.ok) {
    assert.equal(reimported.preset.language, 'english');
    assert.deepEqual(reimported.preset.brandBadge, { show: false, x: 18, y: 8 });
    assert.deepEqual(reimported.preset.footerHandleConfig, { show: true, x: 50, y: 95 });
    assert.equal(reimported.preset.audio.bgmStartSec, 4.5);
    assert.equal(reimported.preset.audio.autoExtendDuration, true);
    assert.equal(reimported.preset.audio.voiceId, 'custom_voice_id_123');
    assert.equal(reimported.preset.audio.extractedSourceMode, 'raw_voiceover');
    assert.equal(reimported.preset.rich2dSceneEngineEnabled, false);
    assert.equal(reimported.preset.renderMode, 'volumetric_25d');
  }
});

