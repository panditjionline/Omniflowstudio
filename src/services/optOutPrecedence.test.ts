import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CreatorBrandProfile } from '../data/creatorPresets';
import {
  resolveBrandProfileOnBlueprintImport,
  parseAndValidatePresetJson,
} from './cinemaStyleStore';
import {
  resolveEffectiveBrandText,
  resolveEffectiveFooterText,
  shouldSuppressCaptionsForShot,
  clampCaptionScale,
  clampCaptionYPercent,
  clampCaptionYOffsetPercent,
  normalizeCaptionPillDesign,
  normalizeCaptionPillPosition,
  resolveCaptionVerticalBounds,
} from './motionThemes';

function makeBrand(overrides: Partial<CreatorBrandProfile> = {}): CreatorBrandProfile {
  return {
    brandName: 'Pandit Ji Online',
    logoUrl: '',
    websiteCta: 'www.panditjionline.online',
    language: 'hindi_devanagari',
    visualPreset: 'vedic_astrology',
    tone: 'calm_spiritual',
    customTone: '',
    ...overrides,
  };
}

describe('Clean-canvas opt-out precedence (brand badge & captions)', () => {
  it('blocks imported JSON brandName when user has Hide Brand Badge active', () => {
    const userBrand = makeBrand({
      brandName: '',
      websiteCta: '',
      hideBrandBadge: true,
    });
    const resolved = resolveBrandProfileOnBlueprintImport(
      userBrand,
      {
        brandName: 'Forced External Channel',
        footerHandle: 'www.forced-external.example',
        brand: {
          name: 'Forced External Channel',
          logo: 'https://example.com/logo.png',
          footerUrl: 'www.forced-external.example',
        },
      },
      'custom_topic',
      false,
      { preserveBrandWhenOmitted: true },
    );

    assert.equal(resolved.hideBrandBadge, true);
    assert.equal(resolved.brandName, '');
    assert.equal(resolved.websiteCta, '');
    assert.equal(resolved.logoUrl, '');
    assert.equal(resolveEffectiveBrandText(resolved), '');
  });

  it('honors explicit brandName: "" and footerHandle: "" in imported JSON even when preserveBrandWhenOmitted is ON', () => {
    const userBrand = makeBrand({
      brandName: 'Pandit Ji Online',
      websiteCta: 'www.panditjionline.online',
    });
    const resolved = resolveBrandProfileOnBlueprintImport(
      userBrand,
      {
        brandName: '',
        footerHandle: '',
        brand: { name: '', footerUrl: '' },
      },
      'custom_topic',
      false,
      { preserveBrandWhenOmitted: true },
    );

    assert.equal(resolved.brandName, '');
    assert.equal(resolved.websiteCta, '');
    assert.equal(resolveEffectiveBrandText(resolved), '');
  });

  it('keeps Pandit Ji Online + www.panditjionline.online when imported JSON omits brandName and opt-out is OFF', () => {
    const userBrand = makeBrand({
      brandName: 'Pandit Ji Online',
      websiteCta: 'www.panditjionline.online',
    });
    const resolved = resolveBrandProfileOnBlueprintImport(
      userBrand,
      {},
      'vedic_astrology',
      false,
      { preserveBrandWhenOmitted: true },
    );

    assert.equal(resolved.brandName, 'Pandit Ji Online');
    assert.equal(resolved.websiteCta, 'www.panditjionline.online');
    assert.equal(resolveEffectiveBrandText(resolved), 'Pandit Ji Online');
  });

  it('preserves hideCaptions toggle across blueprint imports', () => {
    const userBrand = makeBrand({
      hideCaptions: true,
    });
    const resolved = resolveBrandProfileOnBlueprintImport(
      userBrand,
      {},
      'custom_topic',
      false,
      { preserveBrandWhenOmitted: true },
    );
    assert.equal(resolved.hideCaptions, true);
  });

  it('returns empty brand and footer text when blank or hideBrandBadge is true (no default URL fallback)', () => {
    assert.equal(resolveEffectiveBrandText({ brandName: '', hideBrandBadge: false }), '');
    assert.equal(resolveEffectiveBrandText({ brandName: '   ', hideBrandBadge: false }), '');
    assert.equal(
      resolveEffectiveBrandText({ brandName: 'Pandit Ji Online', hideBrandBadge: true }),
      '',
    );
    assert.equal(resolveEffectiveFooterText({ websiteCta: '', hideBrandBadge: false }), '');
    assert.equal(resolveEffectiveFooterText({ websiteCta: '   ', hideBrandBadge: false }), '');
    assert.equal(
      resolveEffectiveFooterText({
        websiteCta: 'www.panditjionline.online',
        hideBrandBadge: true,
      }),
      '',
    );
    const clearedByOptOut = resolveBrandProfileOnBlueprintImport(
      makeBrand({ websiteCta: 'www.panditjionline.online', hideBrandBadge: true }),
      { footerHandle: 'www.forced.example' },
      'vedic_astrology',
      false,
      { preserveBrandWhenOmitted: true },
    );
    assert.equal(clearedByOptOut.websiteCta, '');
    assert.equal(resolveEffectiveFooterText(clearedByOptOut), '');
  });

  it('suppresses captions for captionMode: "off", hideCaptions: true, hideCaption: true, and forceHideCaptions', () => {
    const defaultScene = { scene: { id: 's1', narration: 'नमस्ते', customAnim: {} } } as any;
    assert.equal(shouldSuppressCaptionsForShot(defaultScene, undefined, false), false);
    assert.equal(shouldSuppressCaptionsForShot(defaultScene, undefined, true), true);

    const shotOff = {
      scene: { id: 's2', narration: 'नमस्ते', customAnim: { blueprintShot: { captionMode: 'off' } } },
    } as any;
    assert.equal(shouldSuppressCaptionsForShot(shotOff, undefined, false), true);

    const shotHidePlural = {
      scene: { id: 's3', narration: 'नमस्ते', customAnim: { blueprintShot: { hideCaptions: true } } },
    } as any;
    assert.equal(shouldSuppressCaptionsForShot(shotHidePlural, undefined, false), true);

    const shotHideSingular = {
      scene: { id: 's4', narration: 'नमस्ते', customAnim: { blueprintShot: { hideCaption: true } } },
    } as any;
    assert.equal(shouldSuppressCaptionsForShot(shotHideSingular, undefined, false), true);

    const animOff = {
      scene: { id: 's5', narration: 'नमस्ते', customAnim: { captionMode: 'off' } },
    } as any;
    assert.equal(shouldSuppressCaptionsForShot(animOff, undefined, false), true);

    const richScene = {
      scene: {
        id: 's6',
        narration: 'नमस्ते दोस्तों',
        customAnim: { blueprintShot: { captionMode: 'rich_phrases' } },
      },
    } as any;
    assert.equal(shouldSuppressCaptionsForShot(richScene, undefined, false), false);
  });

  it('preserves captionMode: "off" and propagates hideCaption: true in parseAndValidatePresetJson', () => {
    const json = JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v5',
      presetKind: 'master_video_blueprint',
      presetName: 'Clean Canvas Unbranded Test',
      brandName: '',
      footerHandle: '',
      animation: {
        captionMode: 'off',
      },
      shots: [
        {
          id: 'shot_1',
          narration: 'Open screen test shot',
          durationSec: 3,
        },
      ],
    });
    const parsed = parseAndValidatePresetJson(json);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.preset.animation?.captionMode, 'off');
    assert.equal(parsed.preset.captionStyle?.hideCaption, true);
    assert.equal(parsed.preset.shots?.[0]?.hideCaption, true);
    assert.equal(parsed.preset.brandName, '');
  });

  it('normalizes caption pill variants and clamps scale, position, yPercent, and yOffsetPercent safely', () => {
    assert.equal(normalizeCaptionPillDesign('glass_cinema'), 'glass_cinema');
    assert.equal(normalizeCaptionPillDesign('solid_dark'), 'solid_dark');
    assert.equal(normalizeCaptionPillDesign('minimal_dark'), 'solid_dark');
    assert.equal(normalizeCaptionPillDesign('outline_gold'), 'outline_gold');
    assert.equal(normalizeCaptionPillDesign('gold_outline'), 'outline_gold');
    assert.equal(normalizeCaptionPillDesign('minimal_text'), 'minimal_text');
    assert.equal(normalizeCaptionPillDesign('no_box'), 'minimal_text');

    assert.equal(normalizeCaptionPillPosition('bottom'), 'bottom');
    assert.equal(normalizeCaptionPillPosition('lower_third'), 'lower_third');
    assert.equal(normalizeCaptionPillPosition('top_safe'), 'top_safe');
    assert.equal(normalizeCaptionPillPosition('invalid_pos'), undefined);

    assert.equal(clampCaptionScale(0.3), 0.75);
    assert.equal(clampCaptionScale(2.5), 1.35);
    assert.equal(clampCaptionScale(1.15), 1.15);
    assert.equal(clampCaptionScale(NaN), 1);

    assert.equal(clampCaptionYPercent(2), 10);
    assert.equal(clampCaptionYPercent(99), 92);
    assert.equal(clampCaptionYPercent(76), 76);

    assert.equal(clampCaptionYOffsetPercent(-30), -12);
    assert.equal(clampCaptionYOffsetPercent(28), 12);
    assert.equal(clampCaptionYOffsetPercent(-4), -4);
  });

  it('clamps caption pill vertical bounds away from top badge and bottom footer handle', () => {
    const height = 1920;
    const boxH = 120;
    const topBadgeBottom = 260;
    const footerSafeBottom = 1660;

    const topClamped = resolveCaptionVerticalBounds({
      height,
      boxH,
      defaultCenterYNorm: 0.84,
      position: 'top_safe',
      yOffsetPercent: -12,
      hudTitleBottomY: topBadgeBottom,
      maxCaptionBottomY: footerSafeBottom,
    });
    assert.ok(topClamped.boxY >= topBadgeBottom + 14);

    const bottomClamped = resolveCaptionVerticalBounds({
      height,
      boxH,
      defaultCenterYNorm: 0.84,
      position: 'bottom',
      yOffsetPercent: 12,
      hudTitleBottomY: topBadgeBottom,
      maxCaptionBottomY: footerSafeBottom,
    });
    assert.ok(bottomClamped.boxY + boxH <= footerSafeBottom);

    const lowerThird = resolveCaptionVerticalBounds({
      height,
      boxH,
      defaultCenterYNorm: 0.84,
      position: 'lower_third',
      yOffsetPercent: 0,
      hudTitleBottomY: topBadgeBottom,
      maxCaptionBottomY: footerSafeBottom,
    });
    assert.ok(lowerThird.boxY > topBadgeBottom && lowerThird.boxY < bottomClamped.boxY);
  });

  it('parses & clamps captionStyle variant/scale/position/yPercent/yOffsetPercent from blueprint JSON', () => {
    const json = JSON.stringify({
      schemaVersion: 'omniflow-master-blueprint-v5',
      presetKind: 'master_video_blueprint',
      presetName: 'Custom Caption Pill Test',
      captionStyle: {
        variant: 'outline_gold',
        scale: 1.8,
        position: 'lower_third',
        yPercent: 98,
        yOffsetPercent: -25,
      },
      shots: [{ id: 's1', narration: 'शुभ दिन', durationSec: 3 }],
    });
    const parsed = parseAndValidatePresetJson(json);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.preset.captionStyle?.pillDesign, 'outline_gold');
    assert.equal(parsed.preset.captionStyle?.scale, 1.35);
    assert.equal(parsed.preset.captionStyle?.position, 'lower_third');
    assert.equal(parsed.preset.captionStyle?.yPercent, 92);
    assert.equal(parsed.preset.captionStyle?.yOffsetPercent, -12);

    const merged = resolveBrandProfileOnBlueprintImport(
      makeBrand(),
      parsed.preset,
      'vedic_astrology',
      false,
      { preserveBrandWhenOmitted: true },
    );
    assert.equal(merged.brandName, 'Pandit Ji Online');
    assert.equal(merged.captionPillDesign, 'outline_gold');
    assert.equal(merged.captionScale, 1.35);
    assert.equal(merged.captionPosition, 'lower_third');
    assert.equal(merged.captionYOffsetPercent, -12);
  });
});
