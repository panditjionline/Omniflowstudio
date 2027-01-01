import {
  BrandPlacementMode,
  CreatorBrandProfile,
  VisualPresetId,
} from '../data/creatorPresets';
import { sanitizeThematicSubLabel } from './autoPilotEngine';
import { evaluateAnimationDrivers } from './animationDriverRegistry';
import {
  drawBlueprint2dScene,
  resolveShotDialogueTurnTimeline,
} from './blueprint2dSceneEngine';
import {
  resolveEffectiveGlowIntensityParity,
  resolveEffectiveRenderModeParity,
} from './exportPipelineHelpers';
import { computeSafeFooterCenterY } from './blueprintGuardrails';
import {
  applyCinematicCameraTransform,
  computeCinematicCameraFrame,
  withAlpha,
} from './blueprintCinematicFx';
import {
  chooseBalancedCaptionLineSplitIndex,
  computeIndicVerticalMetrics,
  drawCrispTextWithStroke,
  hasIndicScript,
  isTrailingCaptionConnectorToken,
  resolveTextStrokeSpec,
} from './indicTextMetrics';
export { chooseBalancedCaptionLineSplitIndex, isTrailingCaptionConnectorToken };
import {
  drawArticulatedCharacter2DStage,
  resolveCharacterRigForShot,
} from './characterRig2dEngine';
import {
  drawEditorialSilhouetteStage,
  EditorialSilhouetteArchetype,
  isJourneyBreakthroughShot,
} from './editorialSilhouetteEngine';
import {
  CustomUploadedGraphic,
  CustomVisualSkillProfile,
  matchCustomGraphicForShotText,
} from './customVisualSkillStore';
import {
  BlueprintFacialExpression,
  BlueprintRenderMode,
  BlueprintVoiceProfile,
  CustomMotionPreset,
  CustomParticleStyle,
  normalizeBlueprintCaptionVariant,
  SceneLayoutMode,
  ShotCustomAnimationSpec,
  StoryboardSceneItem,
} from './mp4DirectorService';
import {
  getFramingVariantMeta,
  getPaletteVariantMeta,
  VideoStyleVariant,
} from './videoStyleVariantService';
import {
  getSelfCodedAnimationById,
  renderSelfCodedAnimationSafe,
} from './selfCodingCanvasEngine';
import { executeCustomShotCodeSafe } from './customShotRendererEngine';
import {
  getCinemaStyleById,
  loadSavedVolumetricRenderMode,
  parseCustomArtDirectionNote,
} from './cinemaStyleStore';
import {
  drawCategoryCinemaAtmosphereBackdrop,
  getCategorySelfCodedPalette,
} from './cinemaArtDirectionEngine';
import {
  CinemaVisualStyleMode,
  detectVedicTopicPalette,
  extractCoverBadgeTitle,
  resolveShotVisualMode,
  VedicTopicPalette,
} from './cinemaMixEngine';
import {
  inferPhoneticVisemeForWord,
  LipSyncVisemeSample,
  LipSyncVisemeTrack,
  sampleLipSyncVisemeAtTime,
  synthesizePreviewViseme,
} from './lipSyncVisemeAnalyzer';
import {
  compositeDigitalHuman3dOntoCanvas,
  inferAvatarRigSettingsForShot,
} from './digitalHuman3dEngine';
import {
  compileShotDirectorSpec,
  drawDirectorFullFrameAction,
  resolveTriggerWordStartNorm,
} from './scriptAnimationDirector';

export type BrowserMotionThemeId = 'stick-story' | 'inside-out' | 'paper-atlas' | 'anime-dramatic';

export type MultiFormatAspectKey = '9:16' | '4:5' | '1:1' | '16:9';

export interface MultiFormatSafeZoneLayout {
  format: MultiFormatAspectKey;
  width: number;
  height: number;
  minDim: number;
  isPortrait: boolean;
  isFourByFive: boolean;
  isSquare: boolean;
  isLandscape: boolean;
  captionMaxWidthNorm: number;
  captionMinWidthNorm: number;
  captionSafeBoxHeightRatio: number;
  captionCustomBoxHeightRatio: number;
  captionDefaultCenterYNorm: number;
  captionMaxBottomWithFooterRatio: number;
  captionMaxBottomNoFooterRatio: number;
  maxWordsPerPhraseRich: number;
  maxWordsPerPhraseCompact: number;
  topHudMarginRatio: number;
  topHudGapRatio: number;
  footerCtaYNorm: number;
  stageSafeTopYRatio: number;
  stageSafeBottomYRatio: number;
}

export function resolveMultiFormatSafeZoneLayout(
  width: number,
  height: number,
): MultiFormatSafeZoneLayout {
  const safeW = Math.max(1, Number.isFinite(width) ? width : 1080);
  const safeH = Math.max(1, Number.isFinite(height) ? height : 1920);
  const minDim = Math.min(safeW, safeH);
  const isSquare = Math.abs(safeW - safeH) < 40;
  const isPortrait = !isSquare && safeH > safeW * 1.1;
  const isFourByFive = isPortrait && safeH <= safeW * 1.38;
  const isLandscape = !isSquare && !isPortrait;
  const format: MultiFormatAspectKey = isSquare
    ? '1:1'
    : isFourByFive
      ? '4:5'
      : isPortrait
        ? '9:16'
        : '16:9';

  if (format === '4:5') {
    return {
      format,
      width: safeW,
      height: safeH,
      minDim,
      isPortrait: true,
      isFourByFive: true,
      isSquare: false,
      isLandscape: false,
      captionMaxWidthNorm: 0.88,
      captionMinWidthNorm: 0.50,
      captionSafeBoxHeightRatio: 0.115,
      captionCustomBoxHeightRatio: 0.18,
      captionDefaultCenterYNorm: 0.858,
      captionMaxBottomWithFooterRatio: 0.870,
      captionMaxBottomNoFooterRatio: 0.914,
      maxWordsPerPhraseRich: 9,
      maxWordsPerPhraseCompact: 4,
      topHudMarginRatio: 0.026,
      topHudGapRatio: 0.0115,
      footerCtaYNorm: 0.931,
      stageSafeTopYRatio: 0.13,
      stageSafeBottomYRatio: 0.81,
    };
  }

  if (format === '1:1') {
    return {
      format,
      width: safeW,
      height: safeH,
      minDim,
      isPortrait: false,
      isFourByFive: false,
      isSquare: true,
      isLandscape: false,
      captionMaxWidthNorm: 0.86,
      captionMinWidthNorm: 0.48,
      captionSafeBoxHeightRatio: 0.125,
      captionCustomBoxHeightRatio: 0.20,
      captionDefaultCenterYNorm: 0.848,
      captionMaxBottomWithFooterRatio: 0.870,
      captionMaxBottomNoFooterRatio: 0.914,
      maxWordsPerPhraseRich: 10,
      maxWordsPerPhraseCompact: 5,
      topHudMarginRatio: 0.025,
      topHudGapRatio: 0.0115,
      footerCtaYNorm: 0.930,
      stageSafeTopYRatio: 0.12,
      stageSafeBottomYRatio: 0.82,
    };
  }

  if (format === '16:9') {
    return {
      format,
      width: safeW,
      height: safeH,
      minDim,
      isPortrait: false,
      isFourByFive: false,
      isSquare: false,
      isLandscape: true,
      captionMaxWidthNorm: 0.84,
      captionMinWidthNorm: 0.44,
      captionSafeBoxHeightRatio: 0.14,
      captionCustomBoxHeightRatio: 0.22,
      captionDefaultCenterYNorm: 0.858,
      captionMaxBottomWithFooterRatio: 0.874,
      captionMaxBottomNoFooterRatio: 0.918,
      maxWordsPerPhraseRich: 11,
      maxWordsPerPhraseCompact: 5,
      topHudMarginRatio: 0.024,
      topHudGapRatio: 0.012,
      footerCtaYNorm: 0.936,
      stageSafeTopYRatio: 0.10,
      stageSafeBottomYRatio: 0.83,
    };
  }

  return {
    format: '9:16',
    width: safeW,
    height: safeH,
    minDim,
    isPortrait: true,
    isFourByFive: false,
    isSquare: false,
    isLandscape: false,
    captionMaxWidthNorm: 0.90,
    captionMinWidthNorm: 0.54,
    captionSafeBoxHeightRatio: 0.088,
    captionCustomBoxHeightRatio: 0.16,
    captionDefaultCenterYNorm: 0.864,
    captionMaxBottomWithFooterRatio: 0.868,
    captionMaxBottomNoFooterRatio: 0.912,
    maxWordsPerPhraseRich: 9,
    maxWordsPerPhraseCompact: 4,
    topHudMarginRatio: 0.028,
    topHudGapRatio: 0.011,
    footerCtaYNorm: 0.932,
    stageSafeTopYRatio: 0.14,
    stageSafeBottomYRatio: 0.80,
  };
}

export type SceneContextKind =
  | 'vedic_kundali'
  | 'vedic_vivah'
  | 'vedic_upay'
  | 'vedic_wealth'
  | 'vedic_graha'
  | 'vedic_yantra'
  | 'vedic_mala'
  | 'vedic_brihaspati'
  | 'editorial_silhouette'
  | 'warning'
  | 'security'
  | 'encryption'
  | 'banking'
  | 'smartphone'
  | 'cta'
  | 'general';

export type CinematicTransitionKind = 'zoom_through' | 'glass_swipe' | 'glow_dissolve';

export interface BrowserMotionThemeMeta {
  id: BrowserMotionThemeId;
  name: string;
  tagline: string;
  previewSwatches: [string, string, string];
  isDark: boolean;
}

export const BROWSER_MOTION_THEMES: BrowserMotionThemeMeta[] = [
  {
    id: 'stick-story',
    name: 'Editorial Story',
    tagline: 'Warm editorial paper + sculpted silhouette stage & animated prop cards',
    previewSwatches: ['#FAF4E8', '#EA580C', '#1F1A17'],
    isDark: false,
  },
  {
    id: 'inside-out',
    name: 'Inside Out',
    tagline: 'Deep cyber-dark grid + glowing HUD, radar sweep & neon encryption visuals',
    previewSwatches: ['#070D19', '#22D3EE', '#10B981'],
    isDark: true,
  },
  {
    id: 'paper-atlas',
    name: 'Paper Atlas',
    tagline: 'Royal Maroon & Deep Indigo manuscript + radiant antique gold filigree & Vedic cards',
    previewSwatches: ['#16112B', '#431024', '#F5C451'],
    isDark: true,
  },
  {
    id: 'anime-dramatic',
    name: 'Anime / Dramatic 2D',
    tagline: '2D canvas rig, high-contrast night/storm palette, rim-light & radial speed-lines (2D stylized FX)',
    previewSwatches: ['#090D1F', '#F43F5E', '#38BDF8'],
    isDark: true,
  },
];

export interface TimedWordToken {
  text: string;
  startNorm: number;
  endNorm: number;
}

export interface CompiledDialogueTurnWindow {
  speakerId: string;
  text: string;
  emotion?: BlueprintFacialExpression;
  startNorm: number;
  endNorm: number;
  voicedStartNorm: number;
  voicedEndNorm: number;
}

export interface CompiledTimelineScene {
  index: number;
  scene: StoryboardSceneItem;
  startSec: number;
  endSec: number;
  durationSec: number;
  context: SceneContextKind;
  transitionKind: CinematicTransitionKind;
  words: TimedWordToken[];
  cleanNarration: string;
  cleanKicker: string;
  cleanCaption: string;
  speakerCharacterId?: string;
  lockedVoiceProfile?: BlueprintVoiceProfile;
  /** Normalized [0..1] start of voiced speech inside this shot (after lead-in) */
  voicedStartNorm?: number;
  /** Normalized [0..1] end of voiced speech inside this shot (before holdEndSec & inter-shot pause) */
  voicedEndNorm?: number;
  /** Exact per-turn windows for multi-speaker dialogueTurns[] inside this shot */
  dialogueTurnWindows?: CompiledDialogueTurnWindow[];
}

export const STUDIO_FONT_FAMILY =
  "'Noto Sans Devanagari', 'Plus Jakarta Sans', system-ui, sans-serif";

const TRANSITION_ROTATION: readonly CinematicTransitionKind[] = [
  'zoom_through',
  'glass_swipe',
  'glow_dissolve',
];

export function pickSceneTransitionKind(sceneIndex: number): CinematicTransitionKind {
  return TRANSITION_ROTATION[sceneIndex % TRANSITION_ROTATION.length];
}

/**
 * Domain-aware keyword + scene_type detector with strict non-repeating per-shot icon switching.
 * Matches shot keywords to distinct center visuals (Gold Coin/Kalash, Shukra Graha Mandala,
 * Lit Diya, Sri Yantra, 12-House Kundali, Lotus CTA) and guarantees consecutive shots never repeat.
 */
export function detectSceneContext(
  scene: StoryboardSceneItem,
  sceneIdx: number,
  totalScenes: number,
  visualPreset?: VisualPresetId,
  previousContext?: SceneContextKind,
): SceneContextKind {
  const text = `${scene.kicker || ''} ${scene.caption || ''} ${scene.title || ''} ${scene.narration || ''}`.toLowerCase();
  const type = (scene.scene_type || '').toLowerCase();
  const isVedicPreset = visualPreset === 'vedic_astrology';

  const hasVedicKeywords =
    /(कुंडली|कुण्डली|सप्तम|द्वितीय|ग्यारहवाँ|ग्यारहवां|एकादश|भाव|ग्रह|दोष|मंगल|मांगलिक|शनि|साढ़ेसाती|राहु|केतु|शुक्र|शुक्रवार|गोचर|दशा|लग्न|विवाह|जीवनसाथी|रिश्ता|मिलान|दांपत्य|बृहस्पति|गुरु|उपाय|पूजा|पार्वती|कात्यायनी|मंत्र|यंत्र|श्रीयंत्र|श्री यंत्र|ईशान|कलश|पोटली|लक्ष्मी|दीप|दीपक|दिया|कपूर|लौंग|संध्याकाल|कमल गट्टे|कमलगट्टे|माला|जाप|108|पीपल|काले तिल|तिल|दान|ज्योतिष|वैदिक|पंडित|आचार्य|परामर्श|kundali|kundli|graha|dosh|mangal|shani|shukra|brihaspati|venus|jupiter|rahu|ketu|vivah|milan|jyotish|vedic|mantra|puja|yantra|kalash|lakshmi|diya|camphor|clove|mala|japa|peepal|daan)/.test(
      text,
    );

  // 0. Final CTA / Acharya Consultation shot -> Radiant Golden Lotus + Tilak Starburst
  const isExplicitCtaText =
    /(subscribe|follow|website|visit|join now|link in bio|consult|book now|सब्सक्राइब|फॉलो|आज ही जुड़ें|जुड़ें|वेबसाइट|अभी देखें|विजिट|आचार्य परामर्श|सटीक वैदिक समाधान|वैदिक समाधान|परामर्श|संपर्क करें)/.test(
      text,
    );
  if (
    type === 'cta_seal' ||
    (sceneIdx === totalScenes - 1 && totalScenes >= 2) ||
    isExplicitCtaText
  ) {
    return 'cta';
  }

  // Helper to ensure NO two consecutive shots repeat the same center icon
  const pickNonRepeating = (
    rankedCandidates: SceneContextKind[],
    fallbackPool: SceneContextKind[],
  ): SceneContextKind => {
    for (const candidate of rankedCandidates) {
      if (candidate !== previousContext) return candidate;
    }
    const rotatedPool = [
      ...fallbackPool.slice(sceneIdx % fallbackPool.length),
      ...fallbackPool.slice(0, sceneIdx % fallbackPool.length),
    ];
    for (const fallback of rotatedPool) {
      if (fallback !== previousContext) return fallback;
    }
    return rankedCandidates[0] || fallbackPool[0];
  };

  // 1. Dedicated Vedic / Jyotish 60fps Animated Vector Pack — context-accurate per-shot icons
  if (isVedicPreset || hasVedicKeywords) {
    const vedicFallbackPool: SceneContextKind[] = [
      'vedic_kundali',
      'vedic_vivah',
      'vedic_brihaspati',
      'vedic_wealth',
      'vedic_graha',
      'vedic_yantra',
      'vedic_upay',
      'vedic_mala',
    ];
    const matched: SceneContextKind[] = [];

    const mentionsShukraOrVivah =
      /(शुक्र(?!वार\s*शाम\s*दीपक)|विवाह\s*सुख|जीवनसाथी|दांपत्य|विवाह|शादी|रिश्ता|मिलान|वर|वधू|प्रेम\s*सुख|shukra|venus|vivah|marriage|soulmate|partner)/i.test(
        text,
      );
    const mentionsBrihaspati =
      /(बृहस्पति|देवगुरु|गुरु\s*ग्रह|गुरुवार|बृहस्पतिवार|brihaspati|devguru|jupiter)/i.test(text);
    const mentionsExplicitDiyaOrShanti =
      /(दीपक|दीप\s*प्रज्वलन|दीप|दिया|पूजन|ग्रह\s*शांति|कपूर|लौंग|संध्याकाल|आरती|जलाएं|जलाएँ|प्रज्वलन|camphor|clove|kapoor|laung|diya|lamp|flame|pujan|graha\s*shanti)/i.test(
        text,
      );
    const isGeneralGrahaDoshIntro =
      /(ग्रह\s*दोष|दोष\s*के\s*कारण|दोष\s*से|कुंडली\s*में\s*दोष|graha\s*dosh)/i.test(text) &&
      !mentionsExplicitDiyaOrShanti;

    // 1A. Golden Shukra / Sacred Wedding Kalash & Lotus Rings (NOT Shri Yantra!)
    // Priority whenever narration mentions शुक्र (Venus) or विवाह सुख / जीवनसाथी
    if (mentionsShukraOrVivah && !mentionsBrihaspati) {
      matched.push('vedic_vivah');
    }

    // 1B. Radiant Golden Brihaspati / Sacred Swastika-Lotus Aura
    // Priority whenever narration mentions बृहस्पति / देवगुरु (instead of generic two-planet collision)
    if (mentionsBrihaspati && !mentionsShukraOrVivah) {
      matched.push('vedic_brihaspati');
    } else if (mentionsBrihaspati && mentionsShukraOrVivah) {
      // If both appear in the same shot, honor whichever is named first (or Brihaspati if देवगुरु)
      const shukraPos = text.search(/(शुक्र|विवाह\s*सुख|जीवनसाथी|venus|shukra)/i);
      const guruPos = text.search(/(बृहस्पति|देवगुरु|brihaspati|devguru|jupiter)/i);
      if (guruPos >= 0 && (shukraPos < 0 || guruPos <= shukraPos)) {
        matched.push('vedic_brihaspati', 'vedic_vivah');
      } else {
        matched.push('vedic_vivah', 'vedic_brihaspati');
      }
    }

    // 1C. Japa Mala (108-bead Kamal Gatta / Mantra Japa)
    const isJapaMalaText =
      /(कमल गट्टे|कमलगट्टे|कमल गट्टा|माला|108|१०८|जाप|जप|बीज मंत्र|मंत्र|रुद्राक्ष|स्फटिक|mala|japa|chant|beads|mantra)/.test(
        text,
      );
    if (isJapaMalaText) {
      matched.push('vedic_mala');
    }

    // 1D. Lit Brass Diya — STRICTLY ONLY when दीपक, पूजन, ग्रह शांति, कपूर/लौंग/संध्याकाल is spoken;
    // NEVER on general ग्रह दोष intro lines!
    if (mentionsExplicitDiyaOrShanti) {
      matched.push('vedic_upay');
    }

    // 1E. Shri Yantra / Ishan Kon / Sacred Geometry (explicit Yantra/Ishan ONLY — never steals Shukra/Vivah)
    const isYantraOrIshanText =
      /(ईशान कोण|ईशान|श्री यंत्र|श्रीयंत्र|यंत्र|स्थापित|yantra|sri yantra|shri yantra|ishan)/.test(
        text,
      );
    if (isYantraOrIshanText && !mentionsShukraOrVivah) {
      matched.push('vedic_yantra');
    }

    // 1F. North Indian Kundli Chart (2nd & 11th Houses, Bhava, Kundli Analysis, Graha Dasha / Graha Dosh)
    const isExplicitKundaliText =
      /(द्वितीय|ग्यारहवाँ|ग्यारहवां|एकादश|कुंडली|कुण्डली|विश्लेषण|ग्रह दशा|ग्रह दोष|दशा|महादशा|शनि दोष|मंगल दोष|पितृ दोष|कालसर्प|सप्तम|दशम|पंचम|नवम|भाव|दोष|मांगलिक|साढ़ेसाती|लग्न|kundali|kundli|dosh|house|bhava|chart|dasha)/.test(
        text,
      );
    if (isExplicitKundaliText || isGeneralGrahaDoshIntro || (isVedicPreset && type === 'kundali_zoom')) {
      matched.push('vedic_kundali');
    }

    // 1G. Wealth / Money / Gold Kalash & Shimmering ₹ Coins
    const isWealthOrKalashText =
      /(धन का न टिकना|धन प्रवाह|धन|आर्थिक|पैसा|खर्च|अनावश्यक खर्च|बचत|लक्ष्मी|महालक्ष्मी|कलश|पोटली|व्यापार|बरकत|संपत्ति|अर्थ|रुपया|कर्ज|आमदनी|मुद्रा|सोना|सिक्का|coin|kalash|potli|wealth|expense|money|lakshmi|income|savings|prosperity|finance|debt)/.test(
        text,
      );
    if (isWealthOrKalashText || (isVedicPreset && type === 'growth_chart')) {
      matched.push('vedic_wealth');
    }

    // 1H. Orbiting Planets (other planets / transits / general planetary alignment)
    const isGrahaPlanetText =
      /(ग्रह|गोचर|नक्षत्र|राशि|सूर्य|चंद्र|बुध|शनि|राहु|केतु|तारा|ब्रह्मांड|planet|graha|transit|cosmic|nakshatra|star)/.test(
        text,
      );
    if (
      !mentionsBrihaspati &&
      !mentionsShukraOrVivah &&
      (isGrahaPlanetText ||
        (isVedicPreset && (type === 'planet_transit' || type === 'cosmic_hook' || type === 'eclipse_shadow')))
    ) {
      matched.push('vedic_graha');
    }

    // 1I. Secondary fallbacks for scene types (never override explicit keyword matches or general ग्रह दोष intro)
    if (matched.length === 0) {
      if (isVedicPreset && type === 'divine_lotus') matched.push('vedic_vivah');
      else if (isVedicPreset && type === 'wealth_yantra') matched.push('vedic_yantra');
      else if (isVedicPreset && type === 'sacred_flame' && !isGeneralGrahaDoshIntro) matched.push('vedic_upay');
    }

    // 1J. Effort / Struggle / Journey Breakthrough Silhouette
    if (
      !isExplicitKundaliText &&
      !isWealthOrKalashText &&
      (isJourneyBreakthroughShot(text, type) || (isVedicPreset && type === 'obstacle_lock'))
    ) {
      matched.push('editorial_silhouette');
    }

    return pickNonRepeating(matched, vedicFallbackPool);
  }

  // 2. Non-Vedic Universal Multi-Domain Vectors (with anti-repeat rotation)
  const universalPool: SceneContextKind[] = [
    'general',
    'encryption',
    'security',
    'banking',
    'smartphone',
    'editorial_silhouette',
    'warning',
  ];
  const matchedUniversal: SceneContextKind[] = [];

  if (isJourneyBreakthroughShot(text, type)) {
    matchedUniversal.push('editorial_silhouette');
  }
  if (
    /(warning|danger|scam|fraud|alert|phishing|hack|trap|mistake|risk|खतरा|सावधान|धोखा|स्कैम|फ्रॉड|चेतावनी|गलती|रिस्क|नुकसान)/.test(
      text,
    ) ||
    type === 'eclipse_shadow'
  ) {
    matchedUniversal.push('warning');
  }
  if (
    /(lock|security|secure|shield|protect|safe|privacy|password|2fa|otp|firewall|सुरक्षा|लॉक|पासवर्ड|प्राइवेसी|सेफ|बचाव|सुरक्षित|ताला)/.test(
      text,
    ) ||
    type === 'obstacle_lock'
  ) {
    matchedUniversal.push('security');
  }
  if (
    /(encrypt|encryption|code|cipher|data|server|network|algorithm|ai|chip|cloud|binary|एन्क्रिप्शन|कोड|डेटा|सर्वर|नेटवर्क|प्रोटोकॉल|साइबर|एल्गोरिदम)/.test(
      text,
    ) ||
    type === 'planet_transit' ||
    type === 'kundali_zoom'
  ) {
    matchedUniversal.push('encryption');
  }
  if (
    /(bank|card|credit|debit|upi|money|payment|wallet|finance|account|wealth|rupee|income|बैंक|कार्ड|यूपीआई|पैसा|पेमेंट|खाता|धन|इनकम|वॉलेट|ट्रांजैक्शन)/.test(
      text,
    ) ||
    type === 'wealth_yantra' ||
    type === 'growth_chart'
  ) {
    matchedUniversal.push('banking');
  }
  if (
    /(smartphone|phone|mobile|browser|browse|app|internet|link|url|wifi|screen|device|स्मार्टफोन|फोन|मोबाइल|ब्राउज़|ब्राउज़र|ऐप|इंटरनेट|लिंक|स्क्रीन|डिवाइस)/.test(
      text,
    )
  ) {
    matchedUniversal.push('smartphone');
  }

  return pickNonRepeating(matchedUniversal, universalPool);
}

// ---------- Math & Easing Helpers ----------

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function springPop(localSec: number, delaySec = 0): number {
  const t = Math.max(0, localSec - delaySec);
  if (t <= 0) return 0;
  if (t > 1.2) return 1;
  return 1 - Math.exp(-8.5 * t) * Math.cos(10.5 * t);
}

/**
 * Smooth 0.35s spring scale-in (0.88 -> 1.0) & fade-in (0 -> 1) when a new shot begins.
 */
function computeShotEntrance(localSec: number): { scale: number; alpha: number } {
  const p = clamp01(localSec / 0.35);
  // Crisp spring overshoot settling cleanly at 1.0 by 0.35s
  const spring = p >= 1 ? 1 : 1 - Math.exp(-9.2 * p) * Math.cos(6.4 * p);
  const scale = 0.88 + 0.12 * spring;
  const alpha = easeOutCubic(p);
  return { scale, alpha };
}

export function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Optical text centering using actualBoundingBoxAscent / Descent
 * so Devanagari matras and English letters sit dead-center inside every pill.
 */
export function drawOpticallyCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  maxWidth?: number,
  strokeOutline?: { color: string; lineWidth: number },
): void {
  const safeText = (text || '').normalize('NFC');
  const prevAlign = ctx.textAlign;
  const prevBaseline = ctx.textBaseline;
  const ctxWithSpacing = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if (typeof ctxWithSpacing.letterSpacing === 'string') {
    ctxWithSpacing.letterSpacing = '0px';
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const metrics = ctx.measureText(safeText);
  const ascent = metrics.actualBoundingBoxAscent || 0;
  const descent = metrics.actualBoundingBoxDescent || 0;
  const isIndic = hasIndicScript(safeText);
  // Protect tall upper/lower Devanagari matras by damping extreme ascent/descent bias slightly so matras stay clear of pill borders
  const rawOpticalShift = ascent > 0 || descent > 0 ? (ascent - descent) * 0.5 : 0;
  const opticalY = isIndic ? centerY + rawOpticalShift * 0.96 : centerY + rawOpticalShift;
  drawCrispTextWithStroke(ctx, safeText, centerX, opticalY, maxWidth, strokeOutline || null);
  ctx.textAlign = prevAlign;
  ctx.textBaseline = prevBaseline;
}

export function drawPill(
  ctx: CanvasRenderingContext2D,
  opts: {
    text: string;
    centerX: number;
    centerY: number;
    font: string;
    textColor: string;
    bgColor: string;
    borderColor?: string;
    borderWidth?: number;
    padX: number;
    padY: number;
    maxWidth?: number;
    logoImg?: HTMLImageElement | null;
    shadowColor?: string;
    strokeColor?: string;
    strokeWidth?: number;
    textOutline?: boolean | string;
    frameWidth?: number;
    frameHeight?: number;
    disableViewportClamp?: boolean;
  },
): { width: number; height: number } {
  const cleanText = (opts.text || '').trim();
  const hasValidLogo = Boolean(opts.logoImg && opts.logoImg.naturalWidth > 0);
  if (!cleanText && !hasValidLogo) {
    return { width: 0, height: 0 };
  }
  ctx.save();
  ctx.font = opts.font;
  const metrics = ctx.measureText(cleanText);
  const fontPxMatch = opts.font.match(/(\d+(?:\.\d+)?)px/);
  const fontPx = fontPxMatch ? parseFloat(fontPxMatch[1]) : 28;
  const indicMetrics = computeIndicVerticalMetrics(cleanText, fontPx, {
    basePadY: opts.padY,
    basePillHeightMult: 1.55,
  });
  const effectivePadY = indicMetrics.padY;
  const logoDiameter = hasValidLogo ? Math.round(fontPx * 1.48) : 0;
  const logoGap = hasValidLogo && cleanText ? Math.round(fontPx * 0.45) : 0;

  const rawCanvasW = ctx.canvas?.width || 0;
  const rawCanvasH = ctx.canvas?.height || 0;
  const currentTx =
    typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
  const txScaleX =
    currentTx && Math.abs(currentTx.b) < 1e-4 && currentTx.a > 0.05
      ? currentTx.a
      : 1;
  const txScaleY =
    currentTx && Math.abs(currentTx.c) < 1e-4 && currentTx.d > 0.05
      ? currentTx.d
      : 1;
  const canvasW =
    opts.frameWidth && opts.frameWidth > 0
      ? opts.frameWidth
      : rawCanvasW > 0
        ? rawCanvasW / txScaleX
        : 0;
  const canvasH =
    opts.frameHeight && opts.frameHeight > 0
      ? opts.frameHeight
      : rawCanvasH > 0
        ? rawCanvasH / txScaleY
        : 0;
  const minPadEdge = canvasW > 0 ? Math.max(10, Math.round(canvasW * 0.02)) : 0;
  const effectiveMaxPillW =
    opts.maxWidth !== undefined
      ? opts.maxWidth
      : canvasW > minPadEdge * 2
        ? canvasW - minPadEdge * 2
        : Infinity;
  const maxTextBoxW = Math.max(24, effectiveMaxPillW - opts.padX * 2 - logoDiameter - logoGap);
  const rawTextW = cleanText ? Math.min(metrics.width, maxTextBoxW) : 0;
  const pillW = rawTextW + opts.padX * 2 + logoDiameter + logoGap;
  const pillH = Math.max(indicMetrics.pillMinHeight, logoDiameter + 10) + effectivePadY * 2;
  const rawX = opts.centerX - pillW / 2;
  const x =
    !opts.disableViewportClamp && canvasW > pillW + minPadEdge * 2
      ? Math.max(minPadEdge, Math.min(canvasW - minPadEdge - pillW, rawX))
      : rawX;
  const clampedCenterX = x + pillW / 2;
  const minPadEdgeY = indicMetrics.isIndic ? Math.max(6, indicMetrics.matraGuardPx + 2) : 4;
  const rawY = opts.centerY - pillH / 2;
  const y =
    !opts.disableViewportClamp && canvasH > pillH + minPadEdgeY * 2
      ? Math.max(minPadEdgeY, Math.min(canvasH - minPadEdgeY - pillH, rawY))
      : rawY;
  const clampedCenterY = y + pillH / 2;

  if (opts.shadowColor) {
    ctx.shadowColor = opts.shadowColor;
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 6;
  }

  drawRoundedRectPath(ctx, x, y, pillW, pillH, pillH / 2);
  ctx.fillStyle = opts.bgColor;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  if (opts.borderColor) {
    ctx.strokeStyle = opts.borderColor;
    ctx.lineWidth = opts.borderWidth ?? 2;
    ctx.stroke();
  }

  if (opts.logoImg) {
    const lx = x + opts.padX + logoDiameter / 2;
    const ly = clampedCenterY;
    ctx.save();
    ctx.beginPath();
    ctx.arc(lx, ly, logoDiameter / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    const imgRatio = opts.logoImg.naturalWidth / Math.max(1, opts.logoImg.naturalHeight);
    let drawW = logoDiameter;
    let drawH = logoDiameter;
    if (imgRatio > 1) drawW = logoDiameter * imgRatio;
    else drawH = logoDiameter / imgRatio;
    ctx.drawImage(opts.logoImg, lx - drawW / 2, ly - drawH / 2, drawW, drawH);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(lx, ly, logoDiameter / 2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  if (cleanText) {
    ctx.fillStyle = opts.textColor;
    const textCenterX = clampedCenterX + (logoDiameter + logoGap) / 2;
    const pillTextStroke = resolveTextStrokeSpec({
      fontPx,
      textColor: opts.textColor,
      strokeColor: opts.strokeColor,
      strokeWidth: opts.strokeWidth,
      textOutline: opts.textOutline,
    });
    drawOpticallyCenteredText(
      ctx,
      cleanText,
      textCenterX,
      clampedCenterY,
      rawTextW + 4,
      pillTextStroke || undefined,
    );
  }
  ctx.restore();

  return { width: pillW, height: pillH };
}

// ---------- Theme Visual Styles ----------

export interface ThemeVisualStyle {
  isDark: boolean;
  bgTop: string;
  bgBottom: string;
  accent: string;
  accentSecondary: string;
  danger: string;
  ink: string;
  inkMuted: string;
  cardBg: string;
  cardBorder: string;
  pillBg: string;
  pillText: string;
  pillBorder: string;
  karaokeCardBg: string;
  karaokeWordActiveBg: string;
  karaokeWordActiveText: string;
  karaokeWordPast: string;
  karaokeWordFuture: string;
}

export function getThemeStyle(
  theme: BrowserMotionThemeId,
  context: SceneContextKind,
  hasAiImage = false,
  styleVariant?: VideoStyleVariant,
): ThemeVisualStyle {
  const lockedPalette = styleVariant ? getPaletteVariantMeta(styleVariant.paletteId) : null;

  if (hasAiImage) {
    // High-contrast cinematic dark readability palette when AI artwork fills the frame
    const accentMap: Record<SceneContextKind, string> = {
      vedic_kundali: '#F59E0B',
      vedic_vivah: '#FB7185',
      vedic_upay: '#FBBF24',
      vedic_wealth: '#F5C451',
      vedic_graha: '#E879F9',
      vedic_yantra: '#F97316',
      vedic_mala: '#FBBF24',
      vedic_brihaspati: '#FACC15',
      editorial_silhouette: '#F59E0B',
      warning: '#FB7185',
      security: '#10B981',
      encryption: '#22D3EE',
      banking: '#FBBF24',
      smartphone: '#A78BFA',
      cta: '#F59E0B',
      general: '#38BDF8',
    };
    const accent = lockedPalette ? lockedPalette.darkAccent : accentMap[context];
    return {
      isDark: true,
      bgTop: '#080A12',
      bgBottom: '#101423',
      accent,
      accentSecondary: lockedPalette ? lockedPalette.secondary : '#FDE68A',
      danger: '#FB7185',
      ink: '#FFFDF8',
      inkMuted: '#E2E8F0',
      cardBg: 'rgba(10, 14, 26, 0.56)',
      cardBorder: withAlpha(accent, 0x88 / 255),
      pillBg: 'rgba(10, 14, 24, 0.86)',
      pillText: '#FFFDF8',
      pillBorder: withAlpha(accent, 0x88 / 255),
      karaokeCardBg: 'rgba(8, 11, 20, 0.84)',
      karaokeWordActiveBg: accent,
      karaokeWordActiveText: '#090D16',
      karaokeWordPast: '#FFFFFF',
      karaokeWordFuture: 'rgba(241, 245, 249, 0.62)',
    };
  }

  if (theme === 'stick-story') {
    const accentByCtx: Record<SceneContextKind, string> = {
      vedic_kundali: '#C2410C',
      vedic_vivah: '#BE185D',
      vedic_upay: '#D97706',
      vedic_wealth: '#B45309',
      vedic_graha: '#9333EA',
      vedic_yantra: '#EA580C',
      vedic_mala: '#D97706',
      vedic_brihaspati: '#CA8A04',
      editorial_silhouette: '#D97706',
      warning: '#DC2626',
      security: '#059669',
      encryption: '#2563EB',
      banking: '#D97706',
      smartphone: '#7C3AED',
      cta: '#EA580C',
      general: '#EA580C',
    };
    const accent = lockedPalette ? lockedPalette.lightAccent : accentByCtx[context];
    return {
      isDark: false,
      bgTop: '#FCF8F0',
      bgBottom: '#EFE4CE',
      accent,
      accentSecondary: lockedPalette ? lockedPalette.darkAccent : '#B45309',
      danger: '#DC2626',
      ink: '#1C1917',
      inkMuted: '#57534E',
      cardBg: 'rgba(255, 253, 248, 0.92)',
      cardBorder: lockedPalette ? withAlpha(accent, 0x44 / 255) : 'rgba(28, 25, 23, 0.14)',
      pillBg: 'rgba(28, 25, 23, 0.92)',
      pillText: '#FFFBF5',
      pillBorder: lockedPalette ? withAlpha(accent, 0x66 / 255) : 'rgba(255,255,255,0.16)',
      karaokeCardBg: 'rgba(255, 251, 244, 0.92)',
      karaokeWordActiveBg: accent,
      karaokeWordActiveText: '#FFFFFF',
      karaokeWordPast: '#1C1917',
      karaokeWordFuture: 'rgba(28, 25, 23, 0.45)',
    };
  }

  if (theme === 'paper-atlas') {
    // Royal Maroon / Deep Indigo & Antique Gold Illuminated Manuscript Theme
    // Completely distinct from the warm light cream Editorial Story theme!
    const accentByCtx: Record<SceneContextKind, string> = {
      vedic_kundali: '#F5C451',
      vedic_vivah: '#FB7185',
      vedic_upay: '#FBBF24',
      vedic_wealth: '#FCD34D',
      vedic_graha: '#F472B6',
      vedic_yantra: '#FB923C',
      vedic_mala: '#F5C451',
      vedic_brihaspati: '#FDE047',
      editorial_silhouette: '#F59E0B',
      warning: '#FB7185',
      security: '#34D399',
      encryption: '#60A5FA',
      banking: '#F5C451',
      smartphone: '#C084FC',
      cta: '#F5C451',
      general: '#F5C451',
    };
    const accent = lockedPalette ? lockedPalette.darkAccent : accentByCtx[context];
    return {
      isDark: true,
      bgTop: '#16112B', // Deep Royal Indigo
      bgBottom: '#431024', // Rich Royal Maroon
      accent,
      accentSecondary: lockedPalette ? lockedPalette.secondary : '#FDE68A',
      danger: '#FB7185',
      ink: '#FFF8EB', // Warm Manuscript Ivory
      inkMuted: '#E5D3B8',
      cardBg: 'rgba(30, 14, 34, 0.84)',
      cardBorder: withAlpha(accent, 0x88 / 255),
      pillBg: 'rgba(22, 11, 28, 0.92)',
      pillText: '#FFF8EB',
      pillBorder: withAlpha(accent, 0xaa / 255),
      karaokeCardBg: 'rgba(20, 10, 26, 0.88)',
      karaokeWordActiveBg: accent,
      karaokeWordActiveText: '#1D0A16',
      karaokeWordPast: '#FFF8EB',
      karaokeWordFuture: 'rgba(255, 240, 214, 0.56)',
    };
  }

  if (theme === 'anime-dramatic') {
    // High-contrast 2D Dramatic / Storm Night palette with electric crimson, cyan & gold rim-light accents
    const accentByCtx: Record<SceneContextKind, string> = {
      vedic_kundali: '#FACC15',
      vedic_vivah: '#F43F5E',
      vedic_upay: '#F59E0B',
      vedic_wealth: '#FCD34D',
      vedic_graha: '#E879F9',
      vedic_yantra: '#FB923C',
      vedic_mala: '#FACC15',
      vedic_brihaspati: '#FDE047',
      editorial_silhouette: '#F43F5E',
      warning: '#FB7185',
      security: '#22D3EE',
      encryption: '#38BDF8',
      banking: '#FACC15',
      smartphone: '#C084FC',
      cta: '#F43F5E',
      general: '#F43F5E',
    };
    const accent = lockedPalette ? lockedPalette.darkAccent : accentByCtx[context];
    return {
      isDark: true,
      bgTop: '#090D1F', // Deep Storm Midnight Indigo
      bgBottom: '#1C0B2B', // High-Contrast Midnight Crimson-Violet
      accent,
      accentSecondary: lockedPalette ? lockedPalette.secondary : '#38BDF8',
      danger: '#FB7185',
      ink: '#FFFDFB',
      inkMuted: '#CBD5E1',
      cardBg: 'rgba(11, 13, 30, 0.84)',
      cardBorder: withAlpha(accent, 0xaa / 255),
      pillBg: 'rgba(9, 11, 26, 0.92)',
      pillText: '#FFFDFB',
      pillBorder: withAlpha(accent, 0xcc / 255),
      karaokeCardBg: 'rgba(8, 10, 22, 0.90)',
      karaokeWordActiveBg: accent,
      karaokeWordActiveText: '#090D1F',
      karaokeWordPast: '#FFFDFB',
      karaokeWordFuture: 'rgba(226, 232, 240, 0.58)',
    };
  }

  // 'inside-out' (Deep Cyber-Dark / Cosmic Dark HUD)
  const accentByCtx: Record<SceneContextKind, string> = {
    vedic_kundali: '#F59E0B',
    vedic_vivah: '#F472B6',
    vedic_upay: '#FBBF24',
    vedic_wealth: '#FCD34D',
    vedic_graha: '#E879F9',
    vedic_yantra: '#FB923C',
    vedic_mala: '#F5C451',
    vedic_brihaspati: '#FDE047',
    editorial_silhouette: '#FBBF24',
    warning: '#FB7185',
    security: '#10B981',
    encryption: '#22D3EE',
    banking: '#FBBF24',
    smartphone: '#A78BFA',
    cta: '#34D399',
    general: '#38BDF8',
  };
  const accent = lockedPalette ? lockedPalette.darkAccent : accentByCtx[context];
  return {
    isDark: true,
    bgTop: '#050914',
    bgBottom: '#0D172A',
    accent,
    accentSecondary: lockedPalette ? lockedPalette.secondary : '#FDE68A',
    danger: '#FB7185',
    ink: '#F8FAFC',
    inkMuted: '#94A3B8',
    cardBg: 'rgba(13, 23, 42, 0.78)',
    cardBorder: withAlpha(accent, 0x66 / 255),
    pillBg: 'rgba(10, 18, 34, 0.88)',
    pillText: '#F8FAFC',
    pillBorder: withAlpha(accent, 0x70 / 255),
    karaokeCardBg: 'rgba(7, 13, 25, 0.86)',
    karaokeWordActiveBg: accent,
    karaokeWordActiveText: '#040812',
    karaokeWordPast: '#F8FAFC',
    karaokeWordFuture: 'rgba(226, 232, 240, 0.45)',
  };
}

function applyCustomStyleOverrides(
  base: ThemeVisualStyle,
  activeSkill?: CustomVisualSkillProfile | null,
  customAnim?: ShotCustomAnimationSpec,
): ThemeVisualStyle {
  const bgTop = customAnim?.bgTop || activeSkill?.bgTop;
  const bgBottom = customAnim?.bgBottom || activeSkill?.bgBottom;
  const accent = customAnim?.accent || activeSkill?.accent;
  const glowColor = customAnim?.glowColor || activeSkill?.glowColor;
  if (!bgTop && !bgBottom && !accent && !glowColor) return base;

  const nextAccent = accent || base.accent;
  const nextSecondary = glowColor || base.accentSecondary;
  const isCustomDarkBg = Boolean(bgTop || bgBottom);
  return {
    ...base,
    isDark: isCustomDarkBg ? true : base.isDark,
    bgTop: bgTop || base.bgTop,
    bgBottom: bgBottom || base.bgBottom,
    accent: nextAccent,
    accentSecondary: nextSecondary,
    ink: isCustomDarkBg ? '#FFF8EB' : base.ink,
    inkMuted: isCustomDarkBg ? '#E5D3B8' : base.inkMuted,
    cardBg: isCustomDarkBg ? 'rgba(18, 10, 22, 0.80)' : base.cardBg,
    cardBorder: withAlpha(nextAccent, 0x88 / 255),
    pillBg: isCustomDarkBg ? 'rgba(15, 9, 20, 0.90)' : base.pillBg,
    pillText: isCustomDarkBg ? '#FFF8EB' : base.pillText,
    pillBorder: withAlpha(nextAccent, 0xaa / 255),
    karaokeCardBg: isCustomDarkBg ? 'rgba(14, 8, 18, 0.88)' : base.karaokeCardBg,
    karaokeWordActiveBg: nextAccent,
    karaokeWordPast: isCustomDarkBg ? '#FFF8EB' : base.karaokeWordPast,
    karaokeWordFuture: isCustomDarkBg ? 'rgba(255, 240, 214, 0.56)' : base.karaokeWordFuture,
  };
}

// ---------- Background, Watermark-Safe 2.5D AI Image Motion & Atmospheric Particles ----------

/**
 * Draws an AI-generated image edge-to-edge while cropping out the bottom-right 8% source region
 * and applying a >= 1.06x bleed scale so third-party provider watermarks (e.g. pollinations.ai)
 * can never leak into the rendered frame at any pan/zoom offset.
 */
function drawWatermarkSafeCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  width: number,
  height: number,
  scale = 1.06,
  panX = 0,
  panY = 0,
  rotationRad = 0,
): void {
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  if (natW <= 0 || natH <= 0) return;

  // Crop away the bottom-right 8% margin where generator badges/watermarks sit
  const cropRatio = 0.92;
  const sw = Math.max(1, Math.floor(natW * cropRatio));
  const sh = Math.max(1, Math.floor(natH * cropRatio));
  const srcRatio = sw / sh;
  const canvasRatio = width / height;

  let drawW = width;
  let drawH = height;
  if (srcRatio > canvasRatio) {
    drawH = height;
    drawW = height * srcRatio;
  } else {
    drawW = width;
    drawH = width / srcRatio;
  }

  const safeScale = Math.max(1.06, scale);
  ctx.save();
  ctx.translate(width / 2 + panX, height / 2 + panY);
  if (rotationRad !== 0) ctx.rotate(rotationRad);
  ctx.scale(safeScale, safeScale);
  ctx.drawImage(img, 0, 0, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

function draw25DImageAndAtmosphere(
  ctx: CanvasRenderingContext2D,
  theme: BrowserMotionThemeId,
  style: ThemeVisualStyle,
  width: number,
  height: number,
  globalTimeSec: number,
  sceneProgress: number,
  cameraMove: StoryboardSceneItem['camera_move'],
  bgImage: HTMLImageElement | null,
  isVedicContext: boolean,
  audioPulse = 0,
  zoomIntensity = 1,
  motionSpeed = 1,
  particleOverride?: CustomParticleStyle,
): void {
  const effZoom = Math.max(0.5, Math.min(2.2, zoomIntensity || 1));
  const effSpeed = Math.max(0.4, Math.min(2.2, motionSpeed || 1));
  const animSec = globalTimeSec * effSpeed;

  // 1. Base theme gradient
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, style.bgTop);
  grad.addColorStop(1, style.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // 2. 2.5D Live Motion AI Image Layer (Watermark-Safe Ken Burns + Sinusoidal Camera Float + Micro-Tilt)
  if (bgImage && bgImage.naturalWidth > 0 && bgImage.naturalHeight > 0) {
    const t = easeInOutCubic(sceneProgress);
    let scale = 1.08 + t * 0.1 * effZoom + audioPulse * 0.014;
    let panX = 0;
    let panY = 0;

    if (cameraMove === 'zoom_out') {
      scale = 1.19 + (effZoom - 1) * 0.06 - t * 0.1 * effZoom + audioPulse * 0.012;
    } else if (cameraMove === 'pan_left') {
      scale = 1.16;
      panX = (0.5 - t) * width * 0.06 * effSpeed;
    } else if (cameraMove === 'pan_right') {
      scale = 1.16;
      panX = (t - 0.5) * width * 0.06 * effSpeed;
    } else if (cameraMove === 'beat_pulse') {
      scale = 1.11 + Math.sin(animSec * 3.8) * 0.025 * effZoom + audioPulse * 0.024;
    } else {
      panY = (0.5 - t) * height * 0.028 * effZoom;
    }

    const floatX = Math.sin(animSec * 0.95) * (width * 0.01);
    const floatY = Math.cos(animSec * 0.78) * (height * 0.008);
    const microTilt = Math.sin(animSec * 0.55) * 0.007;

    drawWatermarkSafeCoverImage(
      ctx,
      bgImage,
      width,
      height,
      scale,
      panX + floatX,
      panY + floatY,
      microTilt,
    );

    // Cinematic dark readability scrim (leaves artwork vivid in center, guarantees crisp captions & top pill)
    const scrim = ctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, 'rgba(6, 9, 18, 0.72)');
    scrim.addColorStop(0.24, 'rgba(6, 9, 18, 0.28)');
    scrim.addColorStop(0.55, 'rgba(6, 9, 18, 0.36)');
    scrim.addColorStop(0.76, 'rgba(6, 9, 18, 0.78)');
    scrim.addColorStop(1, 'rgba(5, 8, 16, 0.92)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);

    // Subtle audio-reactive warm/accent radial light leak for 2.5D depth
    const lightX = width * (0.5 + Math.sin(globalTimeSec * 0.5) * 0.25);
    const lightY = height * 0.28;
    const leakAlpha = 0.14 + audioPulse * 0.16;
    const leak = ctx.createRadialGradient(
      lightX,
      lightY,
      10,
      lightX,
      lightY,
      width * (0.58 + audioPulse * 0.08),
    );
    leak.addColorStop(0, withAlpha(style.accent, leakAlpha));
    leak.addColorStop(1, 'transparent');
    ctx.fillStyle = leak;
    ctx.fillRect(0, 0, width, height);
  } else {
    // 3. Procedural Theme Background (when no AI image is attached to this shot)
    ctx.save();
    if (audioPulse > 0.04) {
      const pulseGlow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.42,
        10,
        width * 0.5,
        height * 0.42,
        Math.min(width, height) * (0.48 + audioPulse * 0.14),
      );
      pulseGlow.addColorStop(0, withAlpha(style.accent, (audioPulse * 48) / 255));
      pulseGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = pulseGlow;
      ctx.fillRect(0, 0, width, height);
    }
    if (theme === 'inside-out') {
      const glow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.42,
        width * 0.05,
        width * 0.5,
        height * 0.42,
        Math.max(width, height) * 0.6,
      );
      glow.addColorStop(0, withAlpha(style.accent, 0.149));
      glow.addColorStop(0.55, withAlpha(style.accentSecondary, 0.063));
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      if (isVedicContext) {
        // Sacred celestial starfield & faint zodiac rings instead of cyber grid for Vedic topics
        ctx.strokeStyle = withAlpha(style.accent, 0x22 / 255);
        ctx.lineWidth = 1.5;
        for (let rIdx = 1; rIdx <= 3; rIdx++) {
          ctx.beginPath();
          ctx.arc(width * 0.5, height * 0.42, Math.min(width, height) * 0.16 * rIdx, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else {
        const gridStep = Math.round(Math.min(width, height) * 0.075);
        const driftY = (globalTimeSec * 28) % gridStep;
        ctx.strokeStyle = withAlpha(style.accent, 0x18 / 255);
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 0; x <= width; x += gridStep) {
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
        }
        for (let y = -gridStep; y <= height + gridStep; y += gridStep) {
          ctx.moveTo(0, y + driftY);
          ctx.lineTo(width, y + driftY);
        }
        ctx.stroke();
      }
    } else if (theme === 'stick-story') {
      const step = Math.round(Math.min(width, height) * 0.055);
      ctx.fillStyle = 'rgba(28, 25, 23, 0.075)';
      for (let y = step; y < height; y += step) {
        for (let x = step; x < width; x += step) {
          ctx.beginPath();
          ctx.arc(x, y, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (theme === 'anime-dramatic') {
      // Dramatic 2D Storm Night Backdrop: dual rim-light horizons + subtle diagonal kinetic slashes
      const stormGlow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.38,
        width * 0.04,
        width * 0.5,
        height * 0.38,
        Math.max(width, height) * 0.68,
      );
      stormGlow.addColorStop(0, withAlpha(style.accent, 0.212));
      stormGlow.addColorStop(0.5, withAlpha(style.accentSecondary, 0.086));
      stormGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = stormGlow;
      ctx.fillRect(0, 0, width, height);

      // Subtle diagonal storm-streak bands (low draw count for 60fps mobile stability)
      ctx.strokeStyle = withAlpha(style.accentSecondary, 0x1a / 255);
      ctx.lineWidth = 2;
      const slashShift = (animSec * 90) % (width * 0.45);
      ctx.beginPath();
      for (let s = -2; s <= 5; s++) {
        const sx = s * (width * 0.24) + slashShift;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx - width * 0.32, height);
      }
      ctx.stroke();
    } else {
      // 'paper-atlas' Royal Maroon / Deep Indigo & Gold Manuscript aesthetic
      const royalGlow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.42,
        width * 0.04,
        width * 0.5,
        height * 0.42,
        Math.max(width, height) * 0.62,
      );
      royalGlow.addColorStop(0, 'rgba(139, 30, 63, 0.36)');
      royalGlow.addColorStop(0.55, 'rgba(245, 196, 81, 0.12)');
      royalGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = royalGlow;
      ctx.fillRect(0, 0, width, height);

      // Subtle golden astronomical meridian arcs
      ctx.strokeStyle = 'rgba(245, 196, 81, 0.18)';
      ctx.lineWidth = 1.5;
      for (let i = 1; i <= 4; i++) {
        ctx.beginPath();
        ctx.arc(width * 0.5, height * 0.43, Math.min(width, height) * (0.14 * i), 0, Math.PI * 2);
        ctx.stroke();
      }
      // Illuminated double antique-gold manuscript frame + corner flourishes
      const m1 = Math.round(Math.min(width, height) * 0.024);
      const m2 = m1 + 9;
      ctx.strokeStyle = 'rgba(245, 196, 81, 0.58)';
      ctx.lineWidth = 2.4;
      ctx.strokeRect(m1, m1, width - m1 * 2, height - m1 * 2);
      ctx.strokeStyle = 'rgba(245, 196, 81, 0.28)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(m2, m2, width - m2 * 2, height - m2 * 2);

      // Gold corner diamond ornaments
      const corners: Array<[number, number]> = [
        [m2, m2],
        [width - m2, m2],
        [width - m2, height - m2],
        [m2, height - m2],
      ];
      ctx.fillStyle = 'rgba(245, 196, 81, 0.72)';
      for (const [cxCorner, cyCorner] of corners) {
        ctx.beginPath();
        ctx.moveTo(cxCorner, cyCorner - 6);
        ctx.lineTo(cxCorner + 6, cyCorner);
        ctx.lineTo(cxCorner, cyCorner + 6);
        ctx.lineTo(cxCorner - 6, cyCorner);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 4. Layered Atmospheric Dust & 25 Floating Golden Light Particles Drifting Slowly Upward
  if (particleOverride !== 'none') {
    ctx.save();
    const moteCount =
      particleOverride === 'sparks' || particleOverride === 'stars'
        ? 30
        : bgImage
          ? 28
          : 25;
    for (let i = 0; i < moteCount; i++) {
      const seed = i * 97.31 + 13.7;
      if (particleOverride === 'sparks') {
        const px = ((seed * 31.7 + Math.sin(animSec * 1.4 + i) * 32) % width + width) % width;
        const py = ((height - ((animSec * (44 + (i % 6) * 14) + seed * 19) % height)) + height) % height;
        const pr = 1.8 + (i % 3) * 1.4;
        ctx.fillStyle = i % 2 === 0 ? style.accent : style.accentSecondary;
        ctx.globalAlpha = 0.45 + 0.4 * Math.sin(animSec * 4 + i);
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      if (particleOverride === 'petals') {
        const px = ((seed * 23.1 + animSec * 18 + Math.sin(animSec * 1.2 + i) * 28) % width + width) % width;
        const py = ((animSec * (26 + (i % 4) * 8) + seed * 13) % height + height) % height;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(animSec * 0.9 + i);
        ctx.fillStyle = i % 2 === 0 ? style.accentSecondary : '#FDA4AF';
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        ctx.ellipse(0, 0, 7, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        continue;
      }
      if (particleOverride === 'stars') {
        const px = ((seed * 41.3) % width + width) % width;
        const py = ((seed * 67.9) % height + height) % height;
        const twinkle = 0.25 + 0.75 * Math.abs(Math.sin(animSec * (1.2 + (i % 4) * 0.4) + i));
        ctx.fillStyle = i % 3 === 0 ? style.accent : '#FFFBEB';
        ctx.globalAlpha = twinkle * 0.75;
        ctx.beginPath();
        ctx.arc(px, py, 1.5 + (i % 3) * 0.9, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      // 25 subtle floating golden dust / bokeh light particles drifting slowly upward
      const speed = 15 + (i % 5) * 6;
      const swayX = Math.sin(animSec * (0.55 + (i % 3) * 0.18) + i * 1.7) * 24;
      const px = (((Math.sin(seed) * 0.5 + 0.5) * width + swayX) % width + width) % width;
      const py =
        (((Math.cos(seed * 1.3) * 0.5 + 0.5) * height - animSec * speed) % height + height) %
        height;
      const isBokeh = i % 5 === 0;
      const pr = isBokeh ? 4.5 + (i % 3) * 2.2 : 1.7 + (i % 3) * 0.95;
      const shimmer = 0.65 + 0.35 * Math.sin(animSec * 2.1 + i * 1.3);
      const baseAlpha = isBokeh ? (bgImage ? 0.22 : 0.16) : bgImage ? 0.54 : 0.42;
      const alpha = baseAlpha * shimmer;
      ctx.fillStyle =
        isVedicContext || theme === 'paper-atlas' || theme === 'stick-story'
          ? i % 3 === 0
            ? `rgba(254, 240, 138, ${alpha})`
            : `rgba(245, 196, 81, ${alpha})`
          : `${style.accent}${Math.round(alpha * 255)
              .toString(16)
              .padStart(2, '0')}`;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Memory/FPS-safe 2D Canvas Speed-Lines & Rim-Light Edge Overlay for "Anime / Dramatic 2D" mode.
 * Draws ONLY along the outer viewport edges so the center character stage, uploaded photos/clips,
 * and HarfBuzz Devanagari captions stay 100% crisp and readable.
 */
function drawAnimeDramaticSpeedLines(opts: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  style: ThemeVisualStyle;
  globalTimeSec: number;
  localSec: number;
  impactBoost: number;
  hasMediaBackdrop: boolean;
}): void {
  const { ctx, width, height, style, globalTimeSec, localSec, impactBoost, hasMediaBackdrop } = opts;
  const cx = width * 0.5;
  const cy = height * 0.43;
  const maxR = Math.hypot(width, height) * 0.64;

  // Automatic memory/FPS-safe density throttling based on canvas pixel area
  const pixelArea = width * height;
  const rayCount = pixelArea > 1_200_000 ? 28 : pixelArea > 600_000 ? 20 : 14;
  const entryFlash = localSec < 0.28 ? (1 - localSec / 0.28) * 0.08 : 0;
  const alphaMul = (hasMediaBackdrop ? 0.52 : 0.78) * (0.72 + impactBoost * 0.45);

  ctx.save();

  // 1. Subtle high-contrast dramatic edge vignette
  const vig = ctx.createRadialGradient(cx, cy, maxR * 0.36, cx, cy, maxR * 1.02);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(0.75, 'rgba(9, 13, 31, 0.16)');
  vig.addColorStop(1, 'rgba(6, 7, 18, 0.56)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  // 2. Outer radial speed-lines (snappy stepped anime-style cadence at ~15Hz over 60fps smooth motion)
  const stepPhase = Math.floor(globalTimeSec * 15) * 0.37;
  for (let i = 0; i < rayCount; i++) {
    const angle = (i / rayCount) * Math.PI * 2 + Math.sin(i * 1.7 + stepPhase) * 0.045;
    const jitter = ((i * 37 + Math.floor(globalTimeSec * 15) * 13) % 10) / 10;
    const innerR = maxR * (0.56 + jitter * 0.18 - impactBoost * 0.06);
    const outerR = maxR * 1.06;
    const spread = 0.008 + (i % 3 === 0 ? 0.008 : 0.003);

    const x1 = cx + Math.cos(angle) * innerR;
    const y1 = cy + Math.sin(angle) * innerR;
    const x2 = cx + Math.cos(angle - spread) * outerR;
    const y2 = cy + Math.sin(angle - spread) * outerR;
    const x3 = cx + Math.cos(angle + spread) * outerR;
    const y3 = cy + Math.sin(angle + spread) * outerR;

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.closePath();

    const isAccentRay = i % 3 === 0;
    const isCyanRay = i % 5 === 0;
    ctx.fillStyle = isAccentRay
      ? style.accent
      : isCyanRay
        ? style.accentSecondary
        : '#F8FAFC';
    ctx.globalAlpha = (isAccentRay ? 0.34 : isCyanRay ? 0.24 : 0.16) * alphaMul;
    ctx.fill();
  }

  // 3. Subtle rim-light top & bottom edge accent glow on scene entry / vocal peak
  if (entryFlash + impactBoost * 0.08 > 0.03) {
    const rimGrad = ctx.createLinearGradient(0, 0, width, 0);
    rimGrad.addColorStop(0, style.accent);
    rimGrad.addColorStop(0.5, style.accentSecondary);
    rimGrad.addColorStop(1, style.accent);
    ctx.globalAlpha = Math.min(0.22, entryFlash + impactBoost * 0.08);
    ctx.fillStyle = rimGrad;
    ctx.fillRect(0, 0, width, Math.max(3, Math.round(height * 0.004)));
    ctx.fillRect(0, height - Math.max(3, Math.round(height * 0.004)), width, Math.max(3, Math.round(height * 0.004)));
  }

  ctx.restore();
}

// ---------- Dedicated Vedic / Jyotish 60fps Animated Vectors (Upgrade 4) ----------

/**
 * 1. Animated 12-House North Indian Diamond Kundali Chart (Strict Jyotish Anti-Clockwise Order)
 * House numbering strictly runs COUNTER-CLOCKWISE from Top-Center Diamond (1 = Lagna):
 *   1 (Top-Center) -> 2 (Top-Left) -> 3 (Upper-Left) -> 4 (Center-Left) ->
 *   5 (Lower-Left) -> 6 (Bottom-Left) -> 7 (Bottom-Center) -> 8 (Bottom-Right) ->
 *   9 (Lower-Right) -> 10 (Center-Right) -> 11 (Upper-Right) -> 12 (Top-Right)
 */
function drawNorthIndianKundaliVector(
  ctx: CanvasRenderingContext2D,
  r: number,
  houses: number[],
  style: ThemeVisualStyle,
  globalSec: number,
  localSec: number,
): void {
  const s = r * 1.04; // half-size of outer Kundali square
  // Default to wealth houses [2, 11] when unspecified so 2nd & 11th houses pulse with warm golden glow
  const activeHouses = new Set(houses && houses.length > 0 ? houses : [2, 11]);

  // Exact polygon vertices for all 12 North Indian Kundali Bhavas (centered at 0,0, strictly Anti-Clockwise)
  const housePolygons: Record<number, Array<[number, number]>> = {
    1: [[0, -s], [s / 2, -s / 2], [0, 0], [-s / 2, -s / 2]], // Top-Center Diamond (Lagna)
    2: [[-s, -s], [0, -s], [-s / 2, -s / 2]], // Top-Left Triangle (2nd House - Dhan Bhava)
    3: [[-s, -s], [-s / 2, -s / 2], [-s, 0]], // Upper-Left Triangle
    4: [[-s, 0], [-s / 2, -s / 2], [0, 0], [-s / 2, s / 2]], // Center-Left Diamond
    5: [[-s, 0], [-s / 2, s / 2], [-s, s]], // Lower-Left Triangle
    6: [[-s, s], [-s / 2, s / 2], [0, s]], // Bottom-Left Triangle
    7: [[0, 0], [s / 2, s / 2], [0, s], [-s / 2, s / 2]], // Bottom-Center Diamond
    8: [[0, s], [s / 2, s / 2], [s, s]], // Bottom-Right Triangle
    9: [[s, s], [s / 2, s / 2], [s, 0]], // Lower-Right Triangle
    10: [[0, 0], [s / 2, -s / 2], [s, 0], [s / 2, s / 2]], // Center-Right Diamond
    11: [[s, 0], [s / 2, -s / 2], [s, -s]], // Upper-Right Triangle (11th House - Labh Bhava)
    12: [[0, -s], [s, -s], [s / 2, -s / 2]], // Top-Right Triangle
  };

  // Exact geometric centroids for all 12 Anti-Clockwise house numbers
  const houseCenters: Record<number, [number, number]> = {
    1: [0, -s * 0.5],
    2: [-s * 0.5, -s * 0.833],
    3: [-s * 0.833, -s * 0.5],
    4: [-s * 0.5, 0],
    5: [-s * 0.833, s * 0.5],
    6: [-s * 0.5, s * 0.833],
    7: [0, s * 0.5],
    8: [s * 0.5, s * 0.833],
    9: [s * 0.833, s * 0.5],
    10: [s * 0.5, 0],
    11: [s * 0.833, -s * 0.5],
    12: [s * 0.5, -s * 0.833],
  };

  const pulse = 0.62 + Math.sin(globalSec * 4.2) * 0.38;
  const goldLine = style.isDark ? '#FBBF24' : '#B45309';

  // Subtle compact cosmic shimmer halo around Kundali (stays tight so it never collides with text above/below)
  ctx.save();
  ctx.strokeStyle = withAlpha(goldLine, 0x44 / 255);
  ctx.lineWidth = 1.6;
  ctx.setLineDash([6, 8]);
  ctx.lineDashOffset = -globalSec * 20;
  ctx.beginPath();
  ctx.arc(0, 0, s * 1.18, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Base Kundali frame fill (translucent sacred dark glass so cosmic starfield stays calm behind it)
  ctx.save();
  ctx.fillStyle = style.isDark ? 'rgba(14, 16, 30, 0.56)' : 'rgba(255, 249, 235, 0.92)';
  ctx.fillRect(-s, -s, s * 2, s * 2);

  // Highlight active Bhava houses (e.g., 2nd & 11th houses) with warm golden radial pulse
  const revealProg = easeOutCubic(Math.min(1, localSec * 2.2));
  const activeHouseList: number[] = [];
  for (let h = 1; h <= 12; h++) {
    if (!activeHouses.has(h)) continue;
    activeHouseList.push(h);
    const pts = housePolygons[h];
    const [hcx, hcy] = houseCenters[h];
    ctx.save();
    ctx.beginPath();
    pts.forEach(([px, py], i) => {
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    const hGlow = ctx.createRadialGradient(hcx, hcy, 2, hcx, hcy, s * 0.72);
    hGlow.addColorStop(0, `rgba(254, 240, 138, ${(0.55 + pulse * 0.35) * revealProg})`);
    hGlow.addColorStop(0.65, `rgba(245, 158, 11, ${(0.3 + pulse * 0.25) * revealProg})`);
    hGlow.addColorStop(1, `rgba(217, 119, 6, ${(0.12 + pulse * 0.14) * revealProg})`);
    ctx.fillStyle = hGlow;
    ctx.fill();
    ctx.strokeStyle = `rgba(254, 240, 138, ${0.55 + pulse * 0.45})`;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.restore();
  }

  // Animated cosmic energy lines flowing between highlighted houses (e.g. 2nd <-> 11th wealth axis)
  if (activeHouseList.length >= 2) {
    const [x1, y1] = houseCenters[activeHouseList[0]];
    const [x2, y2] = houseCenters[activeHouseList[1]];
    ctx.save();
    ctx.strokeStyle = `rgba(254, 240, 138, ${0.45 + pulse * 0.45})`;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -globalSec * 36;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(0, -s * 0.15, x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Travelling golden spark bead along the cosmic aspect line
    const tBead = (globalSec * 0.85) % 1;
    const inv = 1 - tBead;
    const bx = inv * inv * x1 + 2 * inv * tBead * 0 + tBead * tBead * x2;
    const by = inv * inv * y1 + 2 * inv * tBead * (-s * 0.15) + tBead * tBead * y2;
    ctx.fillStyle = '#FFFBEB';
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Outer Square + Diagonals + Inscribed North-Indian Diamond
  ctx.strokeStyle = goldLine;
  ctx.lineWidth = 3.5;
  ctx.strokeRect(-s, -s, s * 2, s * 2);

  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-s, -s);
  ctx.lineTo(s, s);
  ctx.moveTo(s, -s);
  ctx.lineTo(-s, s);
  ctx.moveTo(0, -s);
  ctx.lineTo(s, 0);
  ctx.lineTo(0, s);
  ctx.lineTo(-s, 0);
  ctx.closePath();
  ctx.stroke();

  // Animated cosmic shimmer tracing along the inscribed inner diamond perimeter
  ctx.save();
  ctx.strokeStyle = `rgba(254, 240, 138, ${0.35 + pulse * 0.4})`;
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 18]);
  ctx.lineDashOffset = -globalSec * 42;
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s, 0);
  ctx.lineTo(0, s);
  ctx.lineTo(-s, 0);
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Crisp Anti-Clockwise House Numbers (1-12) with bold golden glow on active houses
  const numFontPx = Math.max(12, Math.round(s * 0.21));
  for (let h = 1; h <= 12; h++) {
    const [cx, cy] = houseCenters[h];
    const isActive = activeHouses.has(h);
    ctx.font = `${isActive ? '800' : '600'} ${isActive ? Math.round(numFontPx * 1.2) : numFontPx}px ${STUDIO_FONT_FAMILY}`;
    ctx.fillStyle = isActive
      ? style.isDark
        ? '#FFFBEB'
        : '#7C2D12'
      : style.isDark
        ? 'rgba(253, 230, 138, 0.64)'
        : 'rgba(120, 53, 15, 0.55)';
    drawOpticallyCenteredText(ctx, String(h), cx, cy);
  }
  ctx.restore();
}

/**
/**
 * 2. Golden Shukra / Sacred Wedding Kalash & Interlocking Lotus Rings (Shukra / Vivah Sukh / Jeevansathi)
 */
function drawVedicVivahVector(
  ctx: CanvasRenderingContext2D,
  r: number,
  style: ThemeVisualStyle,
  globalSec: number,
  localSec: number,
): void {
  const bloom = easeOutCubic(Math.min(1, localSec * 1.6));
  const petalCount = 12;
  const gold = style.isDark ? '#F5C451' : '#B45309';
  const brightGold = '#FEF08A';
  const rose = style.isDark ? '#FB7185' : '#BE185D';

  // Soft golden-rose Shukra aura behind the lotus rings
  const aura = ctx.createRadialGradient(0, 0, r * 0.12, 0, 0, r * 1.24);
  aura.addColorStop(0, 'rgba(254, 240, 138, 0.44)');
  aura.addColorStop(0.5, 'rgba(251, 113, 133, 0.22)');
  aura.addColorStop(1, 'transparent');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.24, 0, Math.PI * 2);
  ctx.fill();

  // Slowly rotating blooming lotus mandala backdrop
  ctx.save();
  ctx.rotate(globalSec * 0.18);
  for (let i = 0; i < petalCount; i++) {
    ctx.save();
    ctx.rotate((i / petalCount) * Math.PI * 2);
    const len = r * (0.88 + 0.18 * bloom);
    const w = r * 0.24;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(w, -len * 0.55, 0, -len);
    ctx.quadraticCurveTo(-w, -len * 0.55, 0, 0);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? withAlpha(gold, 0x2e / 255) : withAlpha(rose, 0x26 / 255);
    ctx.fill();
    ctx.strokeStyle = i % 2 === 0 ? withAlpha(brightGold, 0xaa / 255) : withAlpha(rose, 0x99 / 255);
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Interlocking Golden & Rose-Gold Sacred Wedding Rings flanking the Wedding Kalash
  const ringR = r * 0.44;
  const ringOffset = r * 0.34 + Math.sin(globalSec * 2.2) * r * 0.03;
  ctx.save();
  ctx.shadowColor = gold;
  ctx.shadowBlur = 4;
  ctx.lineWidth = 5.5;
  ctx.strokeStyle = brightGold;
  ctx.beginPath();
  ctx.arc(-ringOffset, r * 0.06, ringR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = rose;
  ctx.beginPath();
  ctx.arc(ringOffset, r * 0.06, ringR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Sacred Golden Wedding Kalash (Mangal Kalash) centered in front of the rings
  const bob = Math.sin(globalSec * 2.6) * r * 0.03;
  ctx.save();
  ctx.translate(0, r * 0.12 + bob);

  // 5 Auspicious Mango Leaves fanning out of the Kalash neck
  for (let lf = -2; lf <= 2; lf++) {
    ctx.save();
    ctx.translate(0, -r * 0.36);
    ctx.rotate(lf * 0.36);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(r * 0.09, -r * 0.18, 0, -r * 0.34);
    ctx.quadraticCurveTo(-r * 0.09, -r * 0.18, 0, 0);
    ctx.closePath();
    ctx.fillStyle = '#15803D';
    ctx.fill();
    ctx.strokeStyle = '#86EFAC';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  // Sacred Coconut resting atop the Kalash
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.44, r * 0.16, r * 0.2, 0, 0, Math.PI * 2);
  const cocoGrad = ctx.createRadialGradient(-r * 0.04, -r * 0.48, 2, 0, -r * 0.44, r * 0.22);
  cocoGrad.addColorStop(0, '#D97706');
  cocoGrad.addColorStop(1, '#78350F');
  ctx.fillStyle = cocoGrad;
  ctx.fill();
  ctx.strokeStyle = brightGold;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Golden Kalash vessel body
  ctx.beginPath();
  ctx.moveTo(-r * 0.22, -r * 0.32);
  ctx.quadraticCurveTo(-r * 0.46, -r * 0.06, -r * 0.34, r * 0.28);
  ctx.quadraticCurveTo(0, r * 0.44, r * 0.34, r * 0.28);
  ctx.quadraticCurveTo(r * 0.46, -r * 0.06, r * 0.22, -r * 0.32);
  ctx.closePath();
  const potGrad = ctx.createLinearGradient(-r * 0.4, -r * 0.3, r * 0.4, r * 0.35);
  potGrad.addColorStop(0, '#B45309');
  potGrad.addColorStop(0.42, '#F5C451');
  potGrad.addColorStop(0.62, '#FEF08A');
  potGrad.addColorStop(1, '#92400E');
  ctx.fillStyle = potGrad;
  ctx.fill();
  ctx.strokeStyle = brightGold;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Kalash flared gold rim + sacred crimson mauli thread
  drawRoundedRectPath(ctx, -r * 0.27, -r * 0.37, r * 0.54, r * 0.09, 5);
  ctx.fillStyle = '#F5C451';
  ctx.fill();
  ctx.strokeStyle = '#DC2626';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-r * 0.24, -r * 0.26);
  ctx.quadraticCurveTo(0, -r * 0.2, r * 0.24, -r * 0.26);
  ctx.stroke();

  // Luminous Shukra Diamond Star Crest above the Wedding Kalash
  const starPulse = 1 + Math.sin(globalSec * 4.8) * 0.2;
  ctx.save();
  ctx.translate(0, -r * 0.84);
  ctx.scale(starPulse, starPulse);
  ctx.fillStyle = '#FFFBEB';
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const rad = k % 2 === 0 ? r * 0.14 : r * 0.05;
    if (k === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

/**
 * 3. Lit Brass Diya + Live Multi-Layer Flickering Flame & Rising Golden Sparks/Incense Wisps
 *    (Camphor / Clove / Sandhyakal / Evening Diya Remedy)
 */
function drawVedicUpayVector(
  ctx: CanvasRenderingContext2D,
  r: number,
  style: ThemeVisualStyle,
  globalSec: number,
): void {
  const gold = style.isDark ? '#FBBF24' : '#B45309';

  // Soft rising fragrant incense wisps (camphor/clove aroma curls) behind flame
  ctx.save();
  for (let w = 0; w < 3; w++) {
    const phase = (globalSec * 0.42 + w * 0.33) % 1;
    const baseY = -r * 0.35 - phase * r * 0.85;
    const driftX = (w - 1) * r * 0.22 + Math.sin(globalSec * 2.4 + w * 2.1 + phase * 4) * r * 0.14;
    ctx.strokeStyle = `rgba(254, 243, 199, ${Math.sin(phase * Math.PI) * 0.28})`;
    ctx.lineWidth = 2.4 - phase * 1.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(driftX, baseY + r * 0.2);
    ctx.quadraticCurveTo(driftX + r * 0.12, baseY + r * 0.08, driftX - r * 0.06, baseY - r * 0.08);
    ctx.stroke();
  }
  ctx.restore();

  // Warm breathing radiant halo behind Diya flame
  const haloBreath = 0.94 + Math.sin(globalSec * 6.8) * 0.08;
  const flameGlow = ctx.createRadialGradient(0, -r * 0.36, 4, 0, -r * 0.36, r * 1.05 * haloBreath);
  flameGlow.addColorStop(0, 'rgba(255, 251, 235, 0.58)');
  flameGlow.addColorStop(0.4, 'rgba(251, 191, 36, 0.30)');
  flameGlow.addColorStop(0.75, 'rgba(249, 115, 22, 0.14)');
  flameGlow.addColorStop(1, 'transparent');
  ctx.fillStyle = flameGlow;
  ctx.beginPath();
  ctx.arc(0, -r * 0.36, r * 1.05 * haloBreath, 0, Math.PI * 2);
  ctx.fill();

  // Live Multi-Layer Flickering Teardrop Flame (dual harmonic organic sway)
  const sway = Math.sin(globalSec * 8.4) * (r * 0.07) + Math.sin(globalSec * 14.3) * (r * 0.028);
  const stretch = 1 + Math.sin(globalSec * 7.1) * 0.085 + Math.cos(globalSec * 12.2) * 0.03;
  ctx.save();
  ctx.translate(0, r * 0.1);

  // Outer Saffron-Orange Teardrop
  const outerGrad = ctx.createLinearGradient(0, 0, 0, -r * 0.88 * stretch);
  outerGrad.addColorStop(0, '#EA580C');
  outerGrad.addColorStop(0.55, '#F97316');
  outerGrad.addColorStop(1, '#FACC15');
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(r * 0.36, -r * 0.18, r * 0.28 + sway * 0.5, -r * 0.58, sway, -r * 0.88 * stretch);
  ctx.bezierCurveTo(-r * 0.28 + sway * 0.5, -r * 0.58, -r * 0.36, -r * 0.18, 0, 0);
  ctx.closePath();
  ctx.fillStyle = outerGrad;
  ctx.fill();

  // Middle Bright Amber Teardrop
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.04);
  ctx.bezierCurveTo(r * 0.22, -r * 0.18, r * 0.18 + sway * 0.4, -r * 0.46, sway * 0.72, -r * 0.66 * stretch);
  ctx.bezierCurveTo(-r * 0.18 + sway * 0.4, -r * 0.46, -r * 0.22, -r * 0.18, 0, -r * 0.04);
  ctx.closePath();
  ctx.fillStyle = '#FDE047';
  ctx.fill();

  // Inner White-Gold Luminous Core
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.07);
  ctx.quadraticCurveTo(r * 0.11, -r * 0.24, sway * 0.4, -r * 0.42 * stretch);
  ctx.quadraticCurveTo(-r * 0.11, -r * 0.24, 0, -r * 0.07);
  ctx.closePath();
  ctx.fillStyle = '#FFFBEB';
  ctx.fill();
  ctx.restore();

  // Sculpted Brass Diya Bowl Base + Pedestal Foot
  ctx.save();
  // Pedestal base
  ctx.beginPath();
  ctx.ellipse(0, r * 0.72, r * 0.36, r * 0.1, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#78350F';
  ctx.fill();
  ctx.strokeStyle = gold;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Main brass lamp body
  ctx.beginPath();
  ctx.moveTo(-r * 0.76, r * 0.14);
  ctx.quadraticCurveTo(0, r * 0.34, r * 0.76, r * 0.14);
  ctx.quadraticCurveTo(r * 0.56, r * 0.7, 0, r * 0.7);
  ctx.quadraticCurveTo(-r * 0.56, r * 0.7, -r * 0.76, r * 0.14);
  ctx.closePath();
  const bowlGrad = ctx.createLinearGradient(-r * 0.76, r * 0.14, r * 0.76, r * 0.7);
  bowlGrad.addColorStop(0, '#FDE047');
  bowlGrad.addColorStop(0.28, '#F59E0B');
  bowlGrad.addColorStop(0.7, '#B45309');
  bowlGrad.addColorStop(1, '#78350F');
  ctx.fillStyle = bowlGrad;
  ctx.fill();
  ctx.strokeStyle = '#FEF08A';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Decorative brass relief arc on diya belly
  ctx.strokeStyle = 'rgba(254, 240, 138, 0.55)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-r * 0.45, r * 0.36);
  ctx.quadraticCurveTo(0, r * 0.52, r * 0.45, r * 0.36);
  ctx.stroke();

  // Subtle white camphor cube + sacred clove buds resting near diya base
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  drawRoundedRectPath(ctx, -r * 0.72, r * 0.56, r * 0.22, r * 0.16, 4);
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(r * 0.52, r * 0.68);
  ctx.lineTo(r * 0.7, r * 0.58);
  ctx.stroke();
  ctx.fillStyle = '#92400E';
  ctx.beginPath();
  ctx.arc(r * 0.72, r * 0.57, 4.2, 0, Math.PI * 2);
  ctx.fill();

  // 8 Rising Warm Golden Sparks
  for (let sp = 0; sp < 8; sp++) {
    const phase = (globalSec * 0.72 + sp * 0.13) % 1;
    const sx = Math.sin(globalSec * 3.1 + sp * 2.2) * r * 0.42;
    const sy = -r * 0.18 - phase * r * 1.05;
    ctx.fillStyle = `rgba(254, 240, 138, ${Math.max(0, (1 - phase) * 0.92)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 3.0 * (1 - phase * 0.45), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 4. Sacred Golden Kalash / Potli with Gently Floating & Shimmering ₹ Gold Coins
 *    (Math.sin bobbing + animated coin shine sweep)
 */
function drawVedicWealthKalashVector(
  ctx: CanvasRenderingContext2D,
  r: number,
  style: ThemeVisualStyle,
  globalSec: number,
  localSec: number,
): void {
  const bloom = easeOutCubic(Math.min(1, localSec * 2.1));
  const shimmer = 0.5 + 0.5 * Math.sin(globalSec * 3.6);
  const goldLight = '#FEF08A';
  const goldMid = '#F59E0B';
  const goldDeep = '#92400E';

  ctx.save();
  ctx.scale(0.92 + 0.08 * bloom, 0.92 + 0.08 * bloom);

  // Warm prosperity aura
  const aura = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.22);
  aura.addColorStop(0, 'rgba(254, 240, 138, 0.46)');
  aura.addColorStop(0.55, 'rgba(245, 158, 11, 0.2)');
  aura.addColorStop(1, 'transparent');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.22, 0, Math.PI * 2);
  ctx.fill();

  // Five auspicious emerald mango leaves fanning from Kalash neck
  const leafAngles = [-0.88, -0.45, 0, 0.45, 0.88];
  for (const ang of leafAngles) {
    ctx.save();
    ctx.translate(0, -r * 0.28);
    ctx.rotate(ang + Math.sin(globalSec * 2.2 + ang) * 0.035);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(r * 0.14, -r * 0.28, 0, -r * 0.52);
    ctx.quadraticCurveTo(-r * 0.14, -r * 0.28, 0, 0);
    ctx.closePath();
    ctx.fillStyle = style.isDark ? '#10B981' : '#059669';
    ctx.fill();
    ctx.strokeStyle = '#A7F3D0';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  // Sacred coconut crown resting on leaves
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.48, r * 0.22, r * 0.27, 0, 0, Math.PI * 2);
  const cocoGrad = ctx.createRadialGradient(-r * 0.06, -r * 0.55, 2, 0, -r * 0.48, r * 0.3);
  cocoGrad.addColorStop(0, '#D97706');
  cocoGrad.addColorStop(0.65, '#92400E');
  cocoGrad.addColorStop(1, '#451A03');
  ctx.fillStyle = cocoGrad;
  ctx.fill();
  ctx.strokeStyle = goldLight;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Golden Kalash / Potli Urn Body
  ctx.beginPath();
  ctx.moveTo(-r * 0.26, -r * 0.28);
  ctx.quadraticCurveTo(-r * 0.68, r * 0.04, -r * 0.46, r * 0.56);
  ctx.quadraticCurveTo(0, r * 0.72, r * 0.46, r * 0.56);
  ctx.quadraticCurveTo(r * 0.68, r * 0.04, r * 0.26, -r * 0.28);
  ctx.closePath();
  const urnGrad = ctx.createLinearGradient(-r * 0.58, -r * 0.2, r * 0.58, r * 0.62);
  urnGrad.addColorStop(0, goldLight);
  urnGrad.addColorStop(0.35, goldMid);
  urnGrad.addColorStop(0.8, '#D97706');
  urnGrad.addColorStop(1, goldDeep);
  ctx.fillStyle = urnGrad;
  ctx.fill();
  ctx.strokeStyle = goldLight;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Kalash decorative collar rim + sacred vermilion thread
  drawRoundedRectPath(ctx, -r * 0.32, -r * 0.34, r * 0.64, r * 0.11, 8);
  ctx.fillStyle = '#FBBF24';
  ctx.fill();
  ctx.strokeStyle = goldLight;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.strokeStyle = '#EF4444';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-r * 0.47, r * 0.02);
  ctx.quadraticCurveTo(0, r * 0.14, r * 0.47, r * 0.02);
  ctx.stroke();

  // Floating & Shimmering ₹ Gold Coins (Math.sin bobbing + animated diagonal coin shine sweep)
  const coins = [
    { x: -r * 0.62, y: r * 0.38, cr: r * 0.23, phase: 0 },
    { x: r * 0.62, y: r * 0.32, cr: r * 0.25, phase: 1.5 },
    { x: 0, y: r * 0.28, cr: r * 0.2, phase: 2.9 },
    { x: -r * 0.58, y: -r * 0.34, cr: r * 0.16, phase: 4.1 },
    { x: r * 0.58, y: -r * 0.3, cr: r * 0.17, phase: 5.2 },
  ];
  for (let i = 0; i < coins.length; i++) {
    const c = coins[i];
    const bobY = Math.sin(globalSec * 3.1 + c.phase) * (r * 0.075);
    const bobX = Math.cos(globalSec * 1.9 + c.phase) * (r * 0.025);
    ctx.save();
    ctx.translate(c.x + bobX, c.y + bobY);

    ctx.beginPath();
    ctx.arc(0, 0, c.cr, 0, Math.PI * 2);
    const cg = ctx.createRadialGradient(-c.cr * 0.3, -c.cr * 0.3, 2, 0, 0, c.cr);
    cg.addColorStop(0, '#FFFBEB');
    cg.addColorStop(0.48, '#FACC15');
    cg.addColorStop(1, '#B45309');
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.strokeStyle = goldLight;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Animated diagonal metallic coin shine sweep clipped inside coin circle
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, c.cr - 1, 0, Math.PI * 2);
    ctx.clip();
    const sweepPos = (((globalSec * 0.85 + i * 0.27) % 1) * 3 - 1.5) * c.cr;
    ctx.rotate(-0.55);
    const shineGrad = ctx.createLinearGradient(sweepPos - c.cr * 0.35, 0, sweepPos + c.cr * 0.35, 0);
    shineGrad.addColorStop(0, 'rgba(255,255,255,0)');
    shineGrad.addColorStop(0.5, 'rgba(255,255,255,0.72)');
    shineGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shineGrad;
    ctx.fillRect(sweepPos - c.cr * 0.4, -c.cr * 1.4, c.cr * 0.8, c.cr * 2.8);
    ctx.restore();

    ctx.fillStyle = '#78350F';
    ctx.font = `800 ${Math.round(c.cr * 1.05)}px ${STUDIO_FONT_FAMILY}`;
    drawOpticallyCenteredText(ctx, '₹', 0, 1);
    ctx.restore();
  }

  // Rising golden prosperity sparkles
  for (let s = 0; s < 6; s++) {
    const phase = (globalSec * 0.65 + s * 0.18) % 1;
    const sx = Math.cos(s * 1.9 + globalSec) * r * 0.68;
    const sy = r * 0.2 - phase * r * 1.1;
    ctx.fillStyle = `rgba(254, 240, 138, ${Math.max(0, (1 - phase) * (0.65 + shimmer * 0.35))})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 5. Twin Glowing Orbiting Planets — Shukra (Venus) & Brihaspati (Jupiter)
 *    smoothly orbiting along concentric golden rings
 */
function drawVedicGrahaMandalaVector(
  ctx: CanvasRenderingContext2D,
  r: number,
  style: ThemeVisualStyle,
  globalSec: number,
  localSec: number,
): void {
  const bloom = easeOutCubic(Math.min(1, localSec * 2.0));
  const gold = style.isDark ? '#F5C451' : '#B45309';
  const brightGold = '#FEF08A';

  ctx.save();
  ctx.scale(0.92 + 0.08 * bloom, 0.92 + 0.08 * bloom);

  // Cosmic radial glow
  const halo = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.25);
  halo.addColorStop(0, 'rgba(254, 240, 138, 0.42)');
  halo.addColorStop(0.5, 'rgba(245, 158, 11, 0.16)');
  halo.addColorStop(1, 'transparent');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
  ctx.fill();

  // Concentric golden orbital rings (Inner Shukra Orbit + Outer Brihaspati Orbit + Zodiacal Halo)
  const innerOrbitR = r * 0.58;
  const outerOrbitR = r * 0.98;

  ctx.save();
  ctx.strokeStyle = withAlpha(gold, 0x99 / 255);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, innerOrbitR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = withAlpha(gold, 0xbb / 255);
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, outerOrbitR, 0, Math.PI * 2);
  ctx.stroke();

  // Outer dashed degree tick ring slowly rotating
  ctx.rotate(globalSec * 0.12);
  ctx.strokeStyle = withAlpha(gold, 0x44 / 255);
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Radiant Central Cosmic Sun / Surya Star Core
  const corePulse = 1 + Math.sin(globalSec * 3.8) * 0.08;
  const coreR = r * 0.24 * corePulse;
  const coreGrad = ctx.createRadialGradient(-coreR * 0.2, -coreR * 0.2, 2, 0, 0, coreR);
  coreGrad.addColorStop(0, '#FFFBEB');
  coreGrad.addColorStop(0.55, '#FACC15');
  coreGrad.addColorStop(1, '#EA580C');
  ctx.fillStyle = coreGrad;
  ctx.shadowColor = '#F59E0B';
  ctx.shadowBlur = 4;
  ctx.beginPath();
  ctx.arc(0, 0, coreR, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Planet 1: SHUKRA (Venus) — luminous pearl-rose diamond sphere on Inner Golden Ring
  const shukraAngle = -globalSec * 0.95 - 0.6;
  const sx = Math.cos(shukraAngle) * innerOrbitR;
  const sy = Math.sin(shukraAngle) * innerOrbitR;
  const shukraR = r * 0.2;

  // Shukra glowing arc trail
  ctx.save();
  ctx.strokeStyle = 'rgba(244, 114, 182, 0.55)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, innerOrbitR, shukraAngle, shukraAngle + 0.72);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(sx, sy);
  ctx.shadowColor = '#F472B6';
  ctx.shadowBlur = 4;
  const shukraGrad = ctx.createRadialGradient(-shukraR * 0.3, -shukraR * 0.3, 2, 0, 0, shukraR);
  shukraGrad.addColorStop(0, '#FFFFFF');
  shukraGrad.addColorStop(0.45, '#FBCFE8');
  shukraGrad.addColorStop(0.85, '#EC4899');
  shukraGrad.addColorStop(1, '#831843');
  ctx.fillStyle = shukraGrad;
  ctx.beginPath();
  ctx.arc(0, 0, shukraR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = brightGold;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();

  // Planet 2: BRIHASPATI (Guru / Jupiter) — majestic golden-amber banded planet on Outer Golden Ring
  const guruAngle = -globalSec * 0.58 + 2.2;
  const gx = Math.cos(guruAngle) * outerOrbitR;
  const gy = Math.sin(guruAngle) * outerOrbitR;
  const guruR = r * 0.26;

  // Brihaspati glowing arc trail
  ctx.save();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.6)';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, outerOrbitR, guruAngle, guruAngle + 0.62);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(gx, gy);
  ctx.shadowColor = '#F59E0B';
  ctx.shadowBlur = 4;
  const guruGrad = ctx.createRadialGradient(-guruR * 0.3, -guruR * 0.3, 2, 0, 0, guruR);
  guruGrad.addColorStop(0, '#FFFBEB');
  guruGrad.addColorStop(0.4, '#FCD34D');
  guruGrad.addColorStop(0.8, '#D97706');
  guruGrad.addColorStop(1, '#78350F');
  ctx.fillStyle = guruGrad;
  ctx.beginPath();
  ctx.arc(0, 0, guruR, 0, Math.PI * 2);
  ctx.fill();

  // Subtle Jupiter equatorial bands clipped inside planet sphere
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, guruR - 1, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = 'rgba(146, 64, 14, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-guruR, -guruR * 0.25);
  ctx.quadraticCurveTo(0, -guruR * 0.12, guruR, -guruR * 0.25);
  ctx.moveTo(-guruR, guruR * 0.22);
  ctx.quadraticCurveTo(0, guruR * 0.34, guruR, guruR * 0.22);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = brightGold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, guruR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/**
 * 6. Sacred Geometric Shri Yantra — slowly rotating (0.15 rad/s) with expanding golden energy ripples
 */
function drawVedicSriYantraVector(
  ctx: CanvasRenderingContext2D,
  r: number,
  style: ThemeVisualStyle,
  globalSec: number,
  localSec: number,
): void {
  const bloom = easeOutCubic(Math.min(1, localSec * 2.0));
  const gold = style.isDark ? '#F5C451' : '#B45309';
  const saffron = '#F97316';
  const brightGold = '#FEF08A';

  ctx.save();
  ctx.scale(0.92 + 0.08 * bloom, 0.92 + 0.08 * bloom);

  // Expanding golden energy ripples radiating continuously from central Bindu
  for (let rp = 0; rp < 3; rp++) {
    const phase = (globalSec * 0.45 + rp / 3) % 1;
    const rippleR = r * (0.25 + phase * 1.15);
    const alpha = Math.max(0, (1 - phase) * 0.58);
    ctx.strokeStyle = `rgba(254, 240, 138, ${alpha})`;
    ctx.lineWidth = 2.6 * (1 - phase * 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, rippleR, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle sacred warm glow
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, r * 1.2);
  glow.addColorStop(0, 'rgba(254, 240, 138, 0.46)');
  glow.addColorStop(0.55, 'rgba(249, 115, 22, 0.18)');
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.2, 0, Math.PI * 2);
  ctx.fill();

  // Outer Bhupura sacred temple square frame
  const sq = r * 1.02;
  ctx.strokeStyle = withAlpha(gold, 0xaa / 255);
  ctx.lineWidth = 2.4;
  ctx.strokeRect(-sq, -sq, sq * 2, sq * 2);
  ctx.strokeStyle = withAlpha(saffron, 0x88 / 255);
  ctx.lineWidth = 1.6;
  ctx.strokeRect(-sq * 0.9, -sq * 0.9, sq * 1.8, sq * 1.8);

  // Slowly rotating sacred lotus & interlocking Shri Yantra geometry (exact 0.15 rad/s)
  ctx.save();
  ctx.rotate(globalSec * 0.15);

  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate((i / 8) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.62);
    ctx.quadraticCurveTo(r * 0.16, -r * 0.78, 0, -r * 0.88);
    ctx.quadraticCurveTo(-r * 0.16, -r * 0.78, 0, -r * 0.62);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? withAlpha(gold, 0x38 / 255) : withAlpha(saffron, 0x38 / 255);
    ctx.fill();
    ctx.strokeStyle = withAlpha(gold, 0xcc / 255);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  ctx.strokeStyle = brightGold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.66, 0, Math.PI * 2);
  ctx.stroke();

  // Interlocking Sri Yantra Triangles (Upward Shiva + Downward Shakti)
  const triangleSpecs = [
    { scale: 0.62, dir: 1, stroke: brightGold, width: 2.5 },
    { scale: 0.62, dir: -1, stroke: gold, width: 2.5 },
    { scale: 0.44, dir: 1, stroke: saffron, width: 2.0 },
    { scale: 0.44, dir: -1, stroke: brightGold, width: 2.0 },
    { scale: 0.26, dir: 1, stroke: gold, width: 1.8 },
    { scale: 0.26, dir: -1, stroke: brightGold, width: 1.8 },
  ];
  for (const tri of triangleSpecs) {
    const tr = r * tri.scale;
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = (k * 2 * Math.PI) / 3 - (Math.PI / 2) * tri.dir;
      const x = Math.cos(a) * tr;
      const y = Math.sin(a) * tr;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = withAlpha(gold, 0x18 / 255);
    ctx.fill();
    ctx.strokeStyle = tri.stroke;
    ctx.lineWidth = tri.width;
    ctx.stroke();
  }
  ctx.restore();

  // Glowing Central Sacred Bindu
  const pulse = 1 + Math.sin(globalSec * 4.5) * 0.22;
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.arc(0, 0, 5.5 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 7. Circular 108-Bead Japa Mala (Kamal Gatta / Mantra Japa)
 *    with a glowing bead indicator advancing around the 108 beads + subtle ॐ center glow
 */
function drawVedicJapaMalaVector(
  ctx: CanvasRenderingContext2D,
  r: number,
  style: ThemeVisualStyle,
  globalSec: number,
  localSec: number,
): void {
  const bloom = easeOutCubic(Math.min(1, localSec * 2.0));
  const gold = style.isDark ? '#F5C451' : '#B45309';
  const brightGold = '#FEF08A';

  ctx.save();
  ctx.scale(0.92 + 0.08 * bloom, 0.92 + 0.08 * bloom);

  // Soft spiritual golden aura around ॐ center
  const omPulse = 0.94 + Math.sin(globalSec * 2.8) * 0.08;
  const aura = ctx.createRadialGradient(0, r * 0.04, r * 0.08, 0, r * 0.04, r * 1.18);
  aura.addColorStop(0, `rgba(254, 240, 138, ${0.42 * omPulse})`);
  aura.addColorStop(0.5, 'rgba(245, 158, 11, 0.16)');
  aura.addColorStop(1, 'transparent');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, r * 0.04, r * 1.18, 0, Math.PI * 2);
  ctx.fill();

  // Golden thread circle underlying the 108 beads
  const malaR = r * 0.96;
  const centerY = r * 0.06;
  ctx.strokeStyle = withAlpha(gold, 0x88 / 255);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, centerY, malaR, 0, Math.PI * 2);
  ctx.stroke();

  // Draw all 108 Kamal Gatta beads cleanly around the sacred circle (starting from top Meru bead)
  const totalBeads = 108;
  const activeBeadIdx = Math.floor(globalSec * 9.5) % totalBeads;
  const baseBeadR = Math.max(2.1, r * 0.036);

  for (let i = 0; i < totalBeads; i++) {
    const angle = -Math.PI / 2 + (i / totalBeads) * Math.PI * 2;
    const bx = Math.cos(angle) * malaR;
    const by = centerY + Math.sin(angle) * malaR;

    // Distance behind active bead (creates a smooth glowing chant comet across 7 beads)
    const lag = (activeBeadIdx - i + totalBeads) % totalBeads;
    const isActive = lag === 0;
    const isTrail = lag > 0 && lag <= 7;

    if (isActive) {
      ctx.save();
      ctx.fillStyle = '#FFFBEB';
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(bx, by, baseBeadR * 2.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (isTrail) {
      const trailFade = 1 - lag / 8;
      ctx.fillStyle = `rgba(254, 240, 138, ${0.45 + trailFade * 0.5})`;
      ctx.beginPath();
      ctx.arc(bx, by, baseBeadR * (1.05 + trailFade * 0.65), 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Natural Kamal Gatta dark-gold bead with subtle alternating highlight
      ctx.fillStyle = i % 9 === 0 ? gold : style.isDark ? '#92400E' : '#78350F';
      ctx.beginPath();
      ctx.arc(bx, by, baseBeadR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = withAlpha(brightGold, 0x55 / 255);
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  }

  // Top Sacred Sumeru / Guru Bead + Saffron Silk Tassel
  const meruY = centerY - malaR - r * 0.08;
  ctx.save();
  ctx.fillStyle = '#F59E0B';
  ctx.strokeStyle = brightGold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, meruY, r * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Delicate saffron tassel above Meru bead
  ctx.strokeStyle = '#F97316';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  for (let t = -2; t <= 2; t++) {
    ctx.beginPath();
    ctx.moveTo(0, meruY - r * 0.11);
    ctx.lineTo(t * r * 0.045, meruY - r * 0.28);
    ctx.stroke();
  }
  ctx.restore();

  // Subtle Breathing Sacred ॐ (Om) Center Glow
  ctx.save();
  ctx.translate(0, centerY);
  ctx.scale(omPulse, omPulse);
  ctx.font = `800 ${Math.round(r * 0.86)}px ${STUDIO_FONT_FAMILY}`;
  ctx.fillStyle = brightGold;
  ctx.shadowColor = '#F59E0B';
  ctx.shadowBlur = 4;
  drawOpticallyCenteredText(ctx, 'ॐ', 0, 2);
  ctx.restore();

  ctx.restore();
}

/**
 * 8. Radiant Golden Brihaspati / Sacred Swastika-Lotus Aura (बृहस्पति / देवगुरु)
 */
function drawVedicBrihaspatiSwastikaVector(
  ctx: CanvasRenderingContext2D,
  r: number,
  style: ThemeVisualStyle,
  globalSec: number,
  localSec: number,
): void {
  const bloom = easeOutCubic(Math.min(1, localSec * 1.8));
  const gold = style.isDark ? '#F5C451' : '#B45309';
  const brightGold = '#FEF08A';
  const saffron = '#F59E0B';
  const breathe = 1 + Math.sin(globalSec * 2.2) * 0.035;

  ctx.save();
  ctx.scale((0.92 + 0.08 * bloom) * breathe, (0.92 + 0.08 * bloom) * breathe);

  // Expanding Brihaspati golden celestial aura ripples
  for (let w = 0; w < 2; w++) {
    const phase = (globalSec * 0.38 + w * 0.5) % 1;
    const waveR = r * (0.62 + phase * 0.68);
    ctx.strokeStyle = `rgba(254, 240, 138, ${(1 - phase) * 0.42})`;
    ctx.lineWidth = 2.4 - phase * 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, waveR, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Radiant golden Brihaspati halo
  const aura = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.25);
  aura.addColorStop(0, 'rgba(254, 240, 138, 0.56)');
  aura.addColorStop(0.48, 'rgba(245, 158, 11, 0.26)');
  aura.addColorStop(1, 'transparent');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
  ctx.fill();

  // Slowly rotating 12-petal Sacred Golden Lotus Aura
  ctx.save();
  ctx.rotate(globalSec * 0.16);
  for (let i = 0; i < 12; i++) {
    ctx.save();
    ctx.rotate((i / 12) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.48);
    ctx.quadraticCurveTo(r * 0.19, -r * 0.78, 0, -r * 1.05);
    ctx.quadraticCurveTo(-r * 0.19, -r * 0.78, 0, -r * 0.48);
    ctx.closePath();
    const pGrad = ctx.createLinearGradient(0, -r * 0.48, 0, -r * 1.05);
    pGrad.addColorStop(0, withAlpha(saffron, 0.333));
    pGrad.addColorStop(1, withAlpha(brightGold, 0.8));
    ctx.fillStyle = pGrad;
    ctx.fill();
    ctx.strokeStyle = brightGold;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Central Luminous Devguru Medallion
  const medR = r * 0.58;
  const medGrad = ctx.createRadialGradient(0, 0, r * 0.05, 0, 0, medR);
  medGrad.addColorStop(0, '#FFFBEB');
  medGrad.addColorStop(0.55, '#F5C451');
  medGrad.addColorStop(1, '#B45309');
  ctx.fillStyle = medGrad;
  ctx.beginPath();
  ctx.arc(0, 0, medR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = brightGold;
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Crisp Auspicious Vedic Swastika (स्वस्तिक) in Deep Temple Gold-Crimson + 4 Sacred Bindus
  const arm = r * 0.28;
  const hook = r * 0.24;
  ctx.save();
  ctx.strokeStyle = '#7C2D12';
  ctx.lineWidth = Math.max(4.5, r * 0.082);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  // Vertical & horizontal sacred axes
  ctx.moveTo(0, -arm);
  ctx.lineTo(0, arm);
  ctx.moveTo(-arm, 0);
  ctx.lineTo(arm, 0);
  // 4 clockwise auspicious arms
  ctx.moveTo(0, -arm);
  ctx.lineTo(hook, -arm);
  ctx.moveTo(arm, 0);
  ctx.lineTo(arm, hook);
  ctx.moveTo(0, arm);
  ctx.lineTo(-hook, arm);
  ctx.moveTo(-arm, 0);
  ctx.lineTo(-arm, -hook);
  ctx.stroke();

  // 4 Sacred Auspicious Bindu Dots in the quadrants
  const bOff = r * 0.14;
  const binduR = Math.max(2.6, r * 0.04);
  ctx.fillStyle = '#DC2626';
  for (const [bx, by] of [
    [bOff, -bOff],
    [bOff, bOff],
    [-bOff, bOff],
    [-bOff, -bOff],
  ]) {
    ctx.beginPath();
    ctx.arc(bx, by, binduR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 4 Orbiting Golden Devguru Radiance Sparks around outer lotus rim
  for (let s = 0; s < 4; s++) {
    const a = globalSec * 0.6 + (s * Math.PI) / 2;
    const sx = Math.cos(a) * r * 1.12;
    const sy = Math.sin(a) * r * 1.12;
    ctx.fillStyle = brightGold;
    ctx.beginPath();
    ctx.arc(sx, sy, 3.2 + Math.sin(globalSec * 5 + s) * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// ---------- Editorial Silhouette Stage & Multi-Domain Centerpiece Vectors ----------

function drawCustomOverlayGraphicCenterpiece(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  r: number,
  motionPreset: CustomMotionPreset,
  style: ThemeVisualStyle,
  globalSec: number,
  localSec: number,
  scaleFactor = 1,
  opacity = 1,
  motionSpeed = 1,
): void {
  const animSec = globalSec * Math.max(0.4, Math.min(2.2, motionSpeed || 1));
  const maxBox = r * 2.45 * Math.max(0.4, Math.min(1.6, scaleFactor || 1));
  const iw = img.naturalWidth || 240;
  const ih = img.naturalHeight || 240;
  const aspect = iw / Math.max(1, ih);
  const drawW = aspect >= 1 ? maxBox : maxBox * aspect;
  const drawH = aspect >= 1 ? maxBox / aspect : maxBox;

  ctx.save();
  ctx.globalAlpha = Math.max(0.15, Math.min(1, opacity || 1));

  // Radiant golden/accent halo behind the custom graphic
  const halo = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, maxBox * 0.65);
  halo.addColorStop(0, withAlpha(style.accent, 0.282));
  halo.addColorStop(0.55, withAlpha(style.accentSecondary, 0.118));
  halo.addColorStop(1, 'transparent');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, maxBox * 0.65, 0, Math.PI * 2);
  ctx.fill();

  if (motionPreset === 'orbit') {
    ctx.rotate(animSec * 0.95);
    const pulse = 1 + Math.sin(animSec * 2.6) * 0.04;
    ctx.scale(pulse, pulse);
  } else if (motionPreset === 'pulse') {
    const s = 1 + Math.sin(animSec * 3.4) * 0.075;
    ctx.scale(s, s);
  } else if (motionPreset === 'ken-burns') {
    const s = 0.96 + Math.min(0.18, localSec * 0.032);
    const px = Math.sin(animSec * 0.65) * r * 0.08;
    const py = Math.cos(animSec * 0.52) * r * 0.06;
    ctx.translate(px, py);
    ctx.scale(s, s);
  } else {
    // 'float'
    const dy = Math.sin(animSec * 2.2) * (r * 0.12);
    const tilt = Math.sin(animSec * 1.1) * 0.045;
    ctx.translate(0, dy);
    ctx.rotate(tilt);
  }

  ctx.shadowColor = withAlpha(style.accent, 0x66 / 255);
  ctx.shadowBlur = 6;
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

function drawContextVectorArt(
  ctx: CanvasRenderingContext2D,
  context: SceneContextKind,
  houses: number[],
  theme: BrowserMotionThemeId,
  style: ThemeVisualStyle,
  cx: number,
  cy: number,
  size: number,
  localSec: number,
  globalSec: number,
  hasAiImage: boolean,
  isVedicBrand = false,
  audioPulse = 0,
  customOverlay?: {
    image: HTMLImageElement;
    motionPreset: CustomMotionPreset;
    scale?: number;
    opacity?: number;
    motionSpeed?: number;
  } | null,
): void {
  // Smooth 0.35s spring scale-in (0.88 -> 1.0) & fade-in whenever a new shot begins
  const entrance = computeShotEntrance(localSec);

  // Dignified Full-Frame 3-Layer Parallax Editorial Silhouette Stage (no box frame — blends seamlessly edge-to-edge)
  if (!customOverlay && context === 'editorial_silhouette') {
    const silhouetteTx = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
    const silhouetteScaleX =
      silhouetteTx && Math.abs(silhouetteTx.b) < 1e-4 && silhouetteTx.a > 0.05 ? silhouetteTx.a : 1;
    const canvasW = (ctx.canvas?.width ? ctx.canvas.width / silhouetteScaleX : 0) || size * 2;
    const stageW = hasAiImage ? size * 1.35 : Math.max(size * 1.85, canvasW * 0.98);
    const stageH = hasAiImage ? size * 0.92 : size * 1.18;
    const archetype: EditorialSilhouetteArchetype = isVedicBrand
      ? 'vedic_seeker'
      : 'modern_traveler';
    ctx.save();
    ctx.globalAlpha *= entrance.alpha;
    ctx.translate(cx, cy);
    ctx.scale(entrance.scale, entrance.scale);
    drawEditorialSilhouetteStage({
      ctx,
      cx: 0,
      cy: 0,
      cardW: stageW,
      cardH: stageH,
      archetype,
      colors: {
        accent: style.accent,
        accentSecondary: style.accentSecondary,
        isDark: style.isDark || hasAiImage,
        cardBg: style.cardBg,
        cardBorder: style.cardBorder,
      },
      globalSec,
      localSec,
      audioPulse,
      dramaticMode: theme === 'anime-dramatic',
    });
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.globalAlpha *= entrance.alpha;
  // When an AI image fills the canvas, keep the centerpiece emblem sleek & compact so artwork breathes!
  const artCenterX = cx;
  const artSize = hasAiImage ? size * 0.72 : size;

  ctx.translate(artCenterX, cy);
  const floatY = Math.sin(globalSec * 2.5) * (artSize * 0.025);
  ctx.translate(0, floatY);
  const effScale = entrance.scale * (1 + audioPulse * 0.025);
  ctx.scale(effScale, effScale);

  // Full-Frame Edge-Less Center Stage (NO inner rounded square box-inside-box around center emblems, Mars orbit, doors, or lotus!)
  ctx.save();
  const softGlowR = artSize * (0.62 + audioPulse * 0.08);
  const softGlow = ctx.createRadialGradient(0, 0, artSize * 0.08, 0, 0, softGlowR);
  softGlow.addColorStop(0, style.isDark || hasAiImage ? withAlpha(style.accent, 0.141) : 'rgba(245, 158, 11, 0.14)');
  softGlow.addColorStop(0.65, style.isDark || hasAiImage ? 'rgba(15, 23, 42, 0.18)' : 'rgba(255, 251, 235, 0.10)');
  softGlow.addColorStop(1, 'transparent');
  ctx.fillStyle = softGlow;
  ctx.beginPath();
  ctx.arc(0, 0, softGlowR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const r = artSize * 0.34;

  if (customOverlay) {
    drawCustomOverlayGraphicCenterpiece(
      ctx,
      customOverlay.image,
      r,
      customOverlay.motionPreset,
      style,
      globalSec,
      localSec,
      customOverlay.scale,
      customOverlay.opacity,
      customOverlay.motionSpeed,
    );
  } else if (context === 'vedic_kundali') {
    drawNorthIndianKundaliVector(ctx, r, houses, style, globalSec, localSec);
  } else if (context === 'vedic_vivah') {
    drawVedicVivahVector(ctx, r, style, globalSec, localSec);
  } else if (context === 'vedic_upay') {
    drawVedicUpayVector(ctx, r, style, globalSec);
  } else if (context === 'vedic_wealth') {
    drawVedicWealthKalashVector(ctx, r, style, globalSec, localSec);
  } else if (context === 'vedic_graha') {
    drawVedicGrahaMandalaVector(ctx, r, style, globalSec, localSec);
  } else if (context === 'vedic_yantra') {
    drawVedicSriYantraVector(ctx, r, style, globalSec, localSec);
  } else if (context === 'vedic_mala') {
    drawVedicJapaMalaVector(ctx, r, style, globalSec, localSec);
  } else if (context === 'vedic_brihaspati') {
    drawVedicBrihaspatiSwastikaVector(ctx, r, style, globalSec, localSec);
  } else if (context === 'warning') {
    const pulse = (globalSec * 1.3) % 1;
    ctx.strokeStyle = `${style.danger}${Math.round((1 - pulse) * 140)
      .toString(16)
      .padStart(2, '0')}`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r * (0.9 + pulse * 0.75), 0, Math.PI * 2);
    ctx.stroke();

    const shake = Math.sin(globalSec * 18) * 2.2;
    ctx.save();
    ctx.translate(shake, 0);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.95);
    ctx.lineTo(r * 0.98, r * 0.78);
    ctx.lineTo(-r * 0.98, r * 0.78);
    ctx.closePath();
    ctx.fillStyle = withAlpha(style.danger, 0x24 / 255);
    ctx.fill();
    ctx.strokeStyle = style.danger;
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fillStyle = style.danger;
    drawRoundedRectPath(ctx, -6, -r * 0.36, 12, r * 0.62, 6);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, r * 0.48, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (context === 'security') {
    const shackleLift = Math.max(0, 1 - easeOutBack(localSec * 1.8)) * 18;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.05);
    ctx.lineTo(r * 0.88, -r * 0.65);
    ctx.quadraticCurveTo(r * 0.9, r * 0.45, 0, r * 1.05);
    ctx.quadraticCurveTo(-r * 0.9, r * 0.45, -r * 0.88, -r * 0.65);
    ctx.closePath();
    ctx.fillStyle = withAlpha(style.accent, 0x22 / 255);
    ctx.fill();
    ctx.strokeStyle = style.accent;
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -r * 0.14 - shackleLift, r * 0.25, Math.PI, 0);
    ctx.strokeStyle = style.ink;
    ctx.lineWidth = 6.5;
    ctx.stroke();

    drawRoundedRectPath(ctx, -r * 0.36, -r * 0.14, r * 0.72, r * 0.56, 12);
    ctx.fillStyle = style.accent;
    ctx.fill();
    ctx.fillStyle = style.isDark ? '#040812' : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, r * 0.08, 7, 0, Math.PI * 2);
    ctx.fill();
    drawRoundedRectPath(ctx, -3.5, r * 0.1, 7, r * 0.18, 3);
    ctx.fill();
  } else if (context === 'encryption') {
    const nodeR = r * 0.88;
    const nodeCount = 6;
    ctx.strokeStyle = withAlpha(style.accent, 0x55 / 255);
    ctx.lineWidth = 2.5;
    for (let i = 0; i < nodeCount; i++) {
      const a1 = (i / nodeCount) * Math.PI * 2 + globalSec * 0.5;
      const a2 = ((i + 1) / nodeCount) * Math.PI * 2 + globalSec * 0.5;
      const x1 = Math.cos(a1) * nodeR;
      const y1 = Math.sin(a1) * nodeR;
      const x2 = Math.cos(a2) * nodeR;
      const y2 = Math.sin(a2) * nodeR;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.moveTo(0, 0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.fillStyle = i % 2 === 0 ? style.accent : style.accentSecondary;
      ctx.beginPath();
      ctx.arc(x1, y1, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
      const hx = Math.cos(a) * r * 0.48;
      const hy = Math.sin(a) * r * 0.48;
      if (i === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.fillStyle = withAlpha(style.accent, 0x28 / 255);
    ctx.fill();
    ctx.strokeStyle = style.accent;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = style.ink;
    ctx.font = `800 ${Math.round(r * 0.34)}px monospace`;
    drawOpticallyCenteredText(ctx, globalSec % 1 > 0.5 ? '01' : '10', 0, 0);
  } else if (context === 'banking') {
    ctx.save();
    ctx.rotate(Math.sin(globalSec * 1.6) * 0.06 - 0.05);
    const cw = r * 2.25;
    const ch = r * 1.42;
    drawRoundedRectPath(ctx, -cw / 2, -ch / 2, cw, ch, 18);
    const cardGrad = ctx.createLinearGradient(-cw / 2, -ch / 2, cw / 2, ch / 2);
    cardGrad.addColorStop(0, style.accent);
    cardGrad.addColorStop(1, style.accentSecondary);
    ctx.fillStyle = cardGrad;
    ctx.fill();

    drawRoundedRectPath(ctx, -cw * 0.36, -ch * 0.16, cw * 0.22, ch * 0.28, 6);
    ctx.fillStyle = '#FDE68A';
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let g = 0; g < 4; g++) {
      drawRoundedRectPath(ctx, -cw * 0.36 + g * (cw * 0.19), ch * 0.24, cw * 0.14, 8, 4);
      ctx.fill();
    }
    ctx.restore();
  } else if (context === 'smartphone') {
    const pw = r * 1.26;
    const ph = r * 2.15;
    drawRoundedRectPath(ctx, -pw / 2, -ph / 2, pw, ph, 24);
    ctx.fillStyle = style.isDark ? '#0B1325' : '#1E1B18';
    ctx.fill();
    ctx.strokeStyle = style.accent;
    ctx.lineWidth = 5;
    ctx.stroke();

    drawRoundedRectPath(ctx, -pw / 2 + 10, -ph / 2 + 18, pw - 20, ph - 36, 14);
    ctx.fillStyle = style.isDark ? '#14223D' : '#FFFDF8';
    ctx.fill();

    drawRoundedRectPath(ctx, -pw / 2 + 18, -ph / 2 + 30, pw - 36, 22, 11);
    ctx.fillStyle = withAlpha(style.accent, 0x33 / 255);
    ctx.fill();

    const scanY = -ph / 2 + 28 + (Math.sin(globalSec * 3.1) * 0.5 + 0.5) * (ph - 64);
    ctx.strokeStyle = style.accent;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-pw / 2 + 14, scanY);
    ctx.lineTo(pw / 2 - 14, scanY);
    ctx.stroke();
  } else if (context === 'cta') {
    if (isVedicBrand) {
      // Radiant Golden Vedic Lotus + Sacred Tilak & Starburst gently breathing (scale 0.96 -> 1.04)
      const breatheScale = 1.0 + Math.sin(globalSec * 2.4) * 0.04;
      const goldPrimary = '#F5C451';
      const goldLight = '#FEF08A';
      const goldDeep = '#B45309';

      // Soft radiant golden aura behind sacred lotus
      const aura = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.28);
      aura.addColorStop(0, 'rgba(254, 240, 138, 0.52)');
      aura.addColorStop(0.5, 'rgba(245, 158, 11, 0.24)');
      aura.addColorStop(1, 'transparent');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.28, 0, Math.PI * 2);
      ctx.fill();

      // Rotating 16-ray sacred starburst halo
      ctx.save();
      ctx.rotate(globalSec * 0.26);
      const rays = 16;
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.58)';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      for (let i = 0; i < rays; i++) {
        const a = (i / rays) * Math.PI * 2;
        const innerR = r * 0.84;
        const outerR = i % 2 === 0 ? r * 1.15 : r * 1.0;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
        ctx.lineTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
        ctx.stroke();
      }
      ctx.restore();

      // Layered Blooming Golden Vedic Lotus gently breathing (0.96 -> 1.04)
      ctx.save();
      ctx.scale(breatheScale, breatheScale);

      // Outer sacred medallion ring
      ctx.strokeStyle = withAlpha(goldPrimary, 0xaa / 255);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
      ctx.stroke();

      // 8 outer golden petals
      const outerPetals = 8;
      for (let i = 0; i < outerPetals; i++) {
        ctx.save();
        ctx.rotate((i / outerPetals) * Math.PI * 2 + globalSec * 0.08);
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.14);
        ctx.quadraticCurveTo(r * 0.26, -r * 0.48, 0, -r * 0.86);
        ctx.quadraticCurveTo(-r * 0.26, -r * 0.48, 0, -r * 0.14);
        ctx.closePath();
        const petalGrad = ctx.createLinearGradient(0, -r * 0.14, 0, -r * 0.86);
        petalGrad.addColorStop(0, goldDeep);
        petalGrad.addColorStop(0.55, '#F59E0B');
        petalGrad.addColorStop(1, goldLight);
        ctx.fillStyle = petalGrad;
        ctx.fill();
        ctx.strokeStyle = goldLight;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }

      // 8 inner offset luminous petals
      for (let i = 0; i < outerPetals; i++) {
        ctx.save();
        ctx.rotate(((i + 0.5) / outerPetals) * Math.PI * 2 - globalSec * 0.08);
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.1);
        ctx.quadraticCurveTo(r * 0.18, -r * 0.36, 0, -r * 0.62);
        ctx.quadraticCurveTo(-r * 0.18, -r * 0.36, 0, -r * 0.1);
        ctx.closePath();
        ctx.fillStyle = 'rgba(254, 240, 138, 0.82)';
        ctx.fill();
        ctx.strokeStyle = goldPrimary;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }

      // Central Sacred Gold Medallion with Vedic Tilak (Urdhva Pundra + Crimson Bindu)
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
      const coreGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 0.3);
      coreGrad.addColorStop(0, '#FFFBEB');
      coreGrad.addColorStop(0.6, '#F5C451');
      coreGrad.addColorStop(1, '#B45309');
      ctx.fillStyle = coreGrad;
      ctx.fill();
      ctx.strokeStyle = goldLight;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Sacred Tilak U-emblem + vermilion flame dot inside medallion
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.11, -r * 0.12);
      ctx.quadraticCurveTo(-r * 0.11, r * 0.12, 0, r * 0.14);
      ctx.quadraticCurveTo(r * 0.11, r * 0.12, r * 0.11, -r * 0.12);
      ctx.stroke();

      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.02, r * 0.045, r * 0.095, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Subtle top saffron highlight dot on the Tilak
      ctx.fillStyle = '#FFFBEB';
      ctx.beginPath();
      ctx.arc(0, -r * 0.055, r * 0.018, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.save();
      ctx.rotate(globalSec * 0.45);
      const rays = 12;
      ctx.strokeStyle = withAlpha(style.accent, 0x66 / 255);
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      for (let i = 0; i < rays; i++) {
        const a = (i / rays) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
        ctx.lineTo(Math.cos(a) * r * 1.05, Math.sin(a) * r * 1.05);
        ctx.stroke();
      }
      ctx.restore();

      const pulseScale = 1 + Math.sin(globalSec * 5) * 0.06;
      ctx.save();
      ctx.scale(pulseScale, pulseScale);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.fillStyle = style.accent;
      ctx.fill();
      ctx.strokeStyle = style.isDark ? '#040812' : '#FFFFFF';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.22, 0);
      ctx.lineTo(r * 0.22, 0);
      ctx.moveTo(r * 0.04, -r * 0.2);
      ctx.lineTo(r * 0.24, 0);
      ctx.lineTo(r * 0.04, r * 0.2);
      ctx.stroke();
      ctx.restore();
    }
  } else if (isVedicBrand) {
    // Borderless Meditating Sage & Glowing Cosmic Aura floating directly on starfield (ZERO rectangular card/equalizer box!)
    ctx.save();
    const breathe = Math.sin(globalSec * 2.1) * (r * 0.035);
    const auraR = r * (1.16 + audioPulse * 0.10);
    const auraGrad = ctx.createRadialGradient(0, -r * 0.14 + breathe, r * 0.1, 0, -r * 0.14 + breathe, auraR);
    auraGrad.addColorStop(0, 'rgba(254, 240, 138, 0.18)');
    auraGrad.addColorStop(0.5, withAlpha(style.accent, 0.086));
    auraGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(0, -r * 0.14 + breathe, auraR, 0, Math.PI * 2);
    ctx.fill();

    // Subtle atmospheric depth ring behind silhouette
    ctx.save();
    ctx.translate(0, -r * 0.42 + breathe);
    ctx.rotate(globalSec * 0.16);
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.18)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Meditating Silhouette in Padmasana (Lotus Posture) with Golden Rim Light
    ctx.translate(0, breathe);
    ctx.fillStyle = '#0D1020';
    ctx.strokeStyle = '#FCD34D';
    ctx.lineWidth = 2.4;
    ctx.shadowColor = '#F59E0B';
    ctx.shadowBlur = 4 + audioPulse * 2;

    // Crossed Lotus Legs
    ctx.beginPath();
    ctx.ellipse(0, r * 0.34, r * 0.58, r * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Flowing Saffron/Obsidian Torso & Shoulders
    ctx.beginPath();
    ctx.moveTo(-r * 0.28, -r * 0.14);
    ctx.quadraticCurveTo(0, -r * 0.24, r * 0.28, -r * 0.14);
    ctx.quadraticCurveTo(r * 0.34, r * 0.12, r * 0.24, r * 0.32);
    ctx.lineTo(-r * 0.24, r * 0.32);
    ctx.quadraticCurveTo(-r * 0.34, r * 0.12, -r * 0.28, -r * 0.14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Meditating Arms Resting in Gyan Mudra
    ctx.lineCap = 'round';
    ctx.lineWidth = r * 0.11;
    ctx.strokeStyle = '#11162B';
    ctx.beginPath();
    ctx.moveTo(-r * 0.24, -r * 0.08);
    ctx.quadraticCurveTo(-r * 0.44, r * 0.12, -r * 0.38, r * 0.26);
    ctx.moveTo(r * 0.24, -r * 0.08);
    ctx.quadraticCurveTo(r * 0.44, r * 0.12, r * 0.38, r * 0.26);
    ctx.stroke();

    // Glowing Gyan Mudra Energy Orbs on Knees
    ctx.fillStyle = 'rgba(254, 240, 138, 0.85)';
    ctx.beginPath();
    ctx.arc(-r * 0.38, r * 0.26, r * (0.05 + audioPulse * 0.02), 0, Math.PI * 2);
    ctx.arc(r * 0.38, r * 0.26, r * (0.05 + audioPulse * 0.02), 0, Math.PI * 2);
    ctx.fill();

    // Head + Topknot (Jata) + Glowing Third-Eye Tilak
    ctx.fillStyle = '#0D1020';
    ctx.strokeStyle = '#FCD34D';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, -r * 0.42, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -r * 0.63, r * 0.075, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glowing Golden Ajna Tilak Point
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(0, -r * 0.44, r * 0.032, 0, Math.PI * 2);
    ctx.fill();

    // Rising Subtle Lotus Glow underneath Padmasana
    const lotusGlow = ctx.createRadialGradient(0, r * 0.44, 4, 0, r * 0.44, r * 0.65);
    lotusGlow.addColorStop(0, 'rgba(251, 191, 36, 0.35)');
    lotusGlow.addColorStop(1, 'transparent');
    ctx.fillStyle = lotusGlow;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.44, r * 0.65, r * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    // Borderless glowing cosmic focus orb for general non-Vedic scenes (no equalizer bar box)
    ctx.save();
    const orbR = r * (0.72 + audioPulse * 0.08);
    const orbGrad = ctx.createRadialGradient(0, 0, r * 0.06, 0, 0, orbR);
    orbGrad.addColorStop(0, '#FFFBEB');
    orbGrad.addColorStop(0.42, style.accent);
    orbGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = orbGrad;
    ctx.beginPath();
    ctx.arc(0, 0, orbR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = withAlpha(style.accent, 0x88 / 255);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

// ---------- Kinetic Karaoke Captions (Zero Single-Word Orphans + HarfBuzz NFC Conjuncts) ----------

/**
 * Splits a shot's timed words into rich, natural multi-word phrases / complete clauses
 * (typically 5–10 words) split at punctuation boundaries (। , ? ! — ; :) so viewers read
 * meaningful phrases synced to audio rather than tiny 1–2 word fragments.
 */
export function buildRichClauseCaptionChunks(
  words: TimedWordToken[],
  minWords = 5,
  maxWords = 10,
): Array<{ startIndex: number; words: TimedWordToken[] }> {
  const n = words.length;
  if (n === 0) return [];
  if (n <= maxWords) return [{ startIndex: 0, words }];

  const clauseEndRx = /[।.?!,;—–:]$/;
  const chunks: Array<{ startIndex: number; words: TimedWordToken[] }> = [];
  let start = 0;

  while (start < n) {
    const remaining = n - start;
    if (remaining <= maxWords) {
      chunks.push({ startIndex: start, words: words.slice(start) });
      break;
    }

    // Look for a natural clause punctuation break between [minWords - 1 .. maxWords + 2]
    let breakLen = -1;
    const minBreak = Math.max(3, minWords - 1);
    const maxBreak = Math.min(maxWords + 2, remaining);
    for (let len = minBreak; len <= maxBreak; len++) {
      const tokenText = (words[start + len - 1]?.text || '').trim();
      if (clauseEndRx.test(tokenText)) {
        breakLen = len;
        if (len >= minWords) break;
      }
    }

    if (breakLen < 0) {
      // No punctuation inside window — pick a balanced chunk length so the remainder isn't a tiny orphan
      // and avoid ending a chunk on a dangling Hindi postposition/connector (e.g. "के", "का", "की", "में").
      const chunksLeft = Math.ceil(remaining / maxWords);
      const targetLen = Math.max(minWords, Math.min(maxWords, Math.ceil(remaining / chunksLeft)));
      const minCand = Math.max(3, minWords - 1);
      const maxCand = Math.min(maxWords + 1, remaining - 3);
      breakLen = targetLen;
      if (isTrailingCaptionConnectorToken(words[start + targetLen - 1]?.text || '')) {
        for (const delta of [-1, 1, -2, 2]) {
          const cand = targetLen + delta;
          if (cand < minCand || cand > maxCand) continue;
          if (!isTrailingCaptionConnectorToken(words[start + cand - 1]?.text || '')) {
            breakLen = cand;
            break;
          }
        }
      }
    }

    chunks.push({
      startIndex: start,
      words: words.slice(start, start + breakLen),
    });
    start += breakLen;
  }

  // Final guard: never leave a tiny trailing orphan (<3 words) when we can merge or rebalance cleanly
  if (chunks.length >= 2) {
    const last = chunks[chunks.length - 1];
    const prev = chunks[chunks.length - 2];
    if (last.words.length < 3 && prev.words.length + last.words.length <= maxWords + 2) {
      prev.words = [...prev.words, ...last.words];
      chunks.pop();
    } else if (last.words.length < 3 && prev.words.length > 3) {
      const combined = [...prev.words, ...last.words];
      let splitAt = Math.ceil(combined.length / 2);
      if (isTrailingCaptionConnectorToken(combined[splitAt - 1]?.text || '')) {
        for (const delta of [-1, 1]) {
          const cand = splitAt + delta;
          if (cand >= 2 && combined.length - cand >= 2 && !isTrailingCaptionConnectorToken(combined[cand - 1]?.text || '')) {
            splitAt = cand;
            break;
          }
        }
      }
      prev.words = combined.slice(0, splitAt);
      last.startIndex = prev.startIndex + splitAt;
      last.words = combined.slice(splitAt);
    }
  }

  return chunks;
}

/**
 * Extracts a clean optional Series / Episode kicker pill (e.g. "सीरीज़: ...", "भाग 1", "नियम 2", "मिथक बनाम सच")
 * while strictly filtering out raw internal debug strings like "Shot 1" or "Scene 2".
 */
export function extractOptionalSeriesKicker(rawKicker?: string | null): string {
  const cleaned = (rawKicker || '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length < 2) return '';
  if (/^(?:shot|scene|slide|frame|part\s*#?)\s*\d+\b/i.test(cleaned) && cleaned.length <= 12) {
    return '';
  }
  if (/^(?:शॉट|सीन|फ्रेम)\s*\d+\b/i.test(cleaned) && cleaned.length <= 14) {
    return '';
  }
  return cleaned.length > 42 ? `${cleaned.slice(0, 41).trim()}…` : cleaned;
}

function normalizePhraseTokens(text: string): string[] {
  return (text || '')
    .normalize('NFC')
    .replace(/[।?!.,:;—–\-…'"()[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

function isKaraokeChunkRepeatingHookBanner(chunkWords: TimedWordToken[], hookTitle: string): boolean {
  const hookTokens = normalizePhraseTokens(hookTitle);
  const chunkTokens = normalizePhraseTokens(chunkWords.map((w) => w.text).join(' '));
  if (hookTokens.length === 0 || chunkTokens.length === 0) return false;
  const hookJoined = hookTokens.join(' ');
  const chunkJoined = chunkTokens.join(' ');
  if (
    chunkJoined === hookJoined ||
    hookJoined.includes(chunkJoined) ||
    chunkJoined.includes(hookJoined)
  ) {
    return true;
  }
  const hookSet = new Set(hookTokens);
  let overlap = 0;
  for (const t of chunkTokens) {
    if (hookSet.has(t)) overlap++;
  }
  const minLen = Math.min(hookTokens.length, chunkTokens.length);
  return minLen > 0 && overlap / minLen >= 0.5;
}

export function shouldSuppressCaptionsForShot(
  scene: Pick<CompiledTimelineScene, 'scene'>,
  style?: Pick<ThemeVisualStyle, never> & { captionMode?: string; hideCaptions?: boolean },
  forceHideCaptions = false,
): boolean {
  if (forceHideCaptions) return true;
  const bpShot = scene.scene.customAnim?.blueprintShot as
    | { hideCaption?: boolean; hideCaptions?: boolean; captionMode?: string }
    | undefined;
  const customAnim = scene.scene.customAnim as
    | { hideCaption?: boolean; hideCaptions?: boolean; captionMode?: string }
    | undefined;
  if (
    bpShot?.hideCaption === true ||
    bpShot?.hideCaptions === true ||
    customAnim?.hideCaption === true ||
    customAnim?.hideCaptions === true ||
    style?.hideCaptions === true
  ) {
    return true;
  }
  const explicitMode = bpShot?.captionMode ?? customAnim?.captionMode ?? style?.captionMode;
  return explicitMode === 'off';
}

export function resolveEffectiveBrandText(
  brand: Pick<CreatorBrandProfile, 'brandName' | 'hideBrandBadge'>,
): string {
  if (brand.hideBrandBadge === true) return '';
  return (brand.brandName || '').trim();
}

export function resolveEffectiveFooterText(
  brand: Pick<CreatorBrandProfile, 'websiteCta' | 'hideBrandBadge'>,
): string {
  if (brand.hideBrandBadge === true) return '';
  return (brand.websiteCta || '').trim();
}

export type CaptionPillDesignId = 'glass_cinema' | 'solid_dark' | 'outline_gold' | 'minimal_text';
export type CaptionPillPositionId = 'bottom' | 'lower_third' | 'top_safe';

export interface UserCaptionPillPrefs {
  design?: CaptionPillDesignId;
  scale?: number;
  position?: CaptionPillPositionId;
  yOffsetPercent?: number;
}

export function clampCaptionScale(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 1;
  return Number(Math.max(0.75, Math.min(1.35, raw)).toFixed(2));
}

export function clampCaptionYPercent(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 84;
  return Number(Math.max(10, Math.min(92, raw)).toFixed(1));
}

export function clampCaptionYOffsetPercent(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Number(Math.max(-12, Math.min(12, raw)).toFixed(1));
}

export function normalizeCaptionPillDesign(raw: unknown): CaptionPillDesignId | undefined {
  if (typeof raw !== 'string') return undefined;
  const norm = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (norm === 'glass_cinema') return 'glass_cinema';
  if (norm === 'solid_dark' || norm === 'minimal_dark') return 'solid_dark';
  if (norm === 'outline_gold' || norm === 'gold_outline') return 'outline_gold';
  if (norm === 'minimal_text' || norm === 'no_box' || norm === 'text_only' || norm === 'none') {
    return 'minimal_text';
  }
  return undefined;
}

export function normalizeCaptionPillPosition(raw: unknown): CaptionPillPositionId | undefined {
  if (typeof raw !== 'string') return undefined;
  const norm = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (norm === 'bottom' || norm === 'lower_third' || norm === 'top_safe') return norm;
  return undefined;
}

export function resolveCaptionVerticalBounds(params: {
  height: number;
  boxH: number;
  defaultCenterYNorm: number;
  position?: CaptionPillPositionId;
  yOffsetPercent?: number;
  explicitCenterYNorm?: number;
  hudTitleBottomY?: number;
  maxCaptionBottomY: number;
}): {
  boxY: number;
  minTopY: number;
  maxTopY: number;
  targetCenterYNorm: number;
} {
  const {
    height,
    boxH,
    defaultCenterYNorm,
    position = 'bottom',
    yOffsetPercent = 0,
    explicitCenterYNorm,
    hudTitleBottomY = 0,
    maxCaptionBottomY,
  } = params;
  const presetCenterYNorm =
    explicitCenterYNorm !== undefined
      ? Math.max(0.10, Math.min(0.92, explicitCenterYNorm))
      : position === 'top_safe'
        ? 0.18
        : position === 'lower_third'
          ? 0.71
          : defaultCenterYNorm;
  const clampedOffsetPct = clampCaptionYOffsetPercent(yOffsetPercent);
  const targetCenterYNorm = Math.max(
    0.10,
    Math.min(0.92, presetCenterYNorm + clampedOffsetPct / 100),
  );
  const minTopY = Math.max(
    Math.round(height * 0.05),
    hudTitleBottomY > 0 ? Math.round(hudTitleBottomY + 14) : 0,
  );
  const maxTopY = Math.max(minTopY, Math.round(maxCaptionBottomY - boxH));
  const rawBoxY = Math.round(height * targetCenterYNorm - boxH / 2);
  const boxY = Math.max(minTopY, Math.min(maxTopY, rawBoxY));
  return { boxY, minTopY, maxTopY, targetCenterYNorm };
}

function drawKineticKaraokeCaptions(
  ctx: CanvasRenderingContext2D,
  scene: CompiledTimelineScene,
  sceneProgress: number,
  style: ThemeVisualStyle,
  width: number,
  height: number,
  isPortrait: boolean,
  activeHookBannerTitle?: string,
  suppressHookDuplicate = false,
  audioPulse = 0,
  rich2dSceneEngineEnabled = true,
  hasVisibleFooterHandle = false,
  hudTitleBottomY = 0,
  reservedBottomFooterTopY = 0,
  forceHideCaptions = false,
  userCaptionPrefs?: UserCaptionPillPrefs,
): void {
  if (shouldSuppressCaptionsForShot(scene, style as ThemeVisualStyle & { captionMode?: string; hideCaptions?: boolean }, forceHideCaptions)) {
    return;
  }
  if (scene.words.length === 0 || scene.words.every((w) => !(w.text || '').trim())) return;

  const isNonSpokenCaptionSym = (txt: string): boolean => {
    const trimmed = (txt || '').trim();
    if (!trimmed || /^\[\s*\]$/.test(trimmed) || /^\(\s*\)$/.test(trimmed) || /^\{\s*\}$/.test(trimmed)) {
      return true;
    }
    return trimmed.replace(/[^\p{L}\p{N}]+/gu, '').length === 0;
  };
  let activeIdx = -1;
  let lastSpokenIdx = -1;
  for (let i = 0; i < scene.words.length; i++) {
    const w = scene.words[i];
    if (isNonSpokenCaptionSym(w.text)) continue;
    if (sceneProgress >= w.startNorm - 0.0001 && sceneProgress <= w.endNorm + 0.0001) {
      activeIdx = i;
      break;
    }
    if (sceneProgress >= w.startNorm - 0.0001) {
      lastSpokenIdx = i;
    }
  }
  if (activeIdx < 0) {
    if (lastSpokenIdx >= 0) {
      activeIdx = lastSpokenIdx;
    } else {
      const firstSpoken = scene.words.findIndex((w) => !isNonSpokenCaptionSym(w.text));
      activeIdx = firstSpoken >= 0 ? firstSpoken : 0;
    }
  }

  const bpShotForSafeZone = scene.scene.customAnim?.blueprintShot;
  // ON: Rich Audio-Synced Phrase / Clause Chunking (5–11 words across 1–2 lines)
  // OFF: Standard/legacy concise 2–5 word karaoke caption chunking
  const explicitCaptionMode =
    (bpShotForSafeZone as { captionMode?: string } | undefined)?.captionMode ??
    (scene.scene.customAnim as { captionMode?: string } | undefined)?.captionMode ??
    (style as { captionMode?: string }).captionMode;
  const useRichPhraseMode =
    explicitCaptionMode === 'standard_short'
      ? false
      : explicitCaptionMode === 'rich_phrases'
        ? true
        : rich2dSceneEngineEnabled;
  const safeLayout = resolveMultiFormatSafeZoneLayout(width, height);
  const minWordsPerPhrase = useRichPhraseMode ? 5 : 2;
  const maxWordsPerPhrase = useRichPhraseMode
    ? safeLayout.maxWordsPerPhraseRich
    : safeLayout.maxWordsPerPhraseCompact;
  const balancedChunks = buildRichClauseCaptionChunks(
    scene.words,
    minWordsPerPhrase,
    maxWordsPerPhrase,
  );
  const activeChunk =
    balancedChunks.find(
      (ch) => activeIdx >= ch.startIndex && activeIdx < ch.startIndex + ch.words.length,
    ) || balancedChunks[balancedChunks.length - 1];
  const chunkStart = activeChunk.startIndex;
  const visibleWords = activeChunk.words;

  // Broadcast Shot 1 Polish: while the top Hook Banner is visible (0.0s–2.5s), skip ONLY if the
  // entire lower caption is virtually identical to the top Hook Title Banner.
  if (
    suppressHookDuplicate &&
    activeHookBannerTitle &&
    visibleWords.length <= 4 &&
    (chunkStart === 0 || isKaraokeChunkRepeatingHookBanner(visibleWords, activeHookBannerTitle))
  ) {
    if (isKaraokeChunkRepeatingHookBanner(visibleWords, activeHookBannerTitle)) {
      return;
    }
  }

  if (bpShotForSafeZone?.hideCaption === true) {
    return;
  }
  const safeZoneOverride = bpShotForSafeZone?.customOverride?.safeZoneOverride;
  const autoShrinkEnabled =
    safeZoneOverride?.autoShrink ?? bpShotForSafeZone?.captionAutoShrink ?? true;
  const hasDevanagari = visibleWords.some((w) => hasIndicScript(w.text));
  const isSquare = safeLayout.isSquare;
  const isFourByFive = safeLayout.isFourByFive;
  const baseFontSize = Math.round(
    isSquare
      ? Math.max(24, width * 0.033)
      : isFourByFive
        ? Math.max(24, width * (hasDevanagari ? 0.032 : 0.034))
        : safeLayout.isPortrait || isPortrait
          ? Math.max(26, width * (hasDevanagari ? 0.034 : 0.036))
          : Math.max(24, height * 0.036),
  );
  const userCaptionScale = clampCaptionScale(userCaptionPrefs?.scale);
  const rawBpFontSize = bpShotForSafeZone?.captionFontSize;
  const unscaledFontSize =
    typeof rawBpFontSize === 'number' && Number.isFinite(rawBpFontSize) && rawBpFontSize > 0
      ? rawBpFontSize <= 3
        ? Math.max(14, Math.min(72, Math.round(baseFontSize * Math.max(0.6, Math.min(1.8, rawBpFontSize)))))
        : Math.max(14, Math.min(72, Math.round(rawBpFontSize)))
      : baseFontSize;
  let fontSize = Math.max(
    14,
    Math.min(82, Math.round(unscaledFontSize * userCaptionScale)),
  );

  const bpCharsEarly = Array.isArray(bpShotForSafeZone?.characters) ? bpShotForSafeZone.characters : [];
  const rawEarlyCaptionVariant = bpShotForSafeZone?.captionVariant
    ? normalizeBlueprintCaptionVariant(bpShotForSafeZone.captionVariant)
    : undefined;
  const sceneDialogueTurnWindows = (scene as {
    dialogueTurnWindows?: Parameters<typeof resolveShotDialogueTurnTimeline>[0]['dialogueTurnWindows'];
  }).dialogueTurnWindows;
  const activeDialogueTurnRes =
    bpShotForSafeZone
      ? resolveShotDialogueTurnTimeline({
          shot: bpShotForSafeZone,
          sceneProgress,
          dialogueTurnWindows: sceneDialogueTurnWindows,
        })
      : null;
  const activeDialogueTurn = activeDialogueTurnRes?.turn ?? null;
  const normalizeSpkTok = (v?: string) =>
    String(v || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u0900-\u097f]+/gi, '_')
      .replace(/^_+|_+$/g, '');
  const resolvedActiveSpeakerTarget =
    (!bpShotForSafeZone?.isNarrator || Boolean(activeDialogueTurn)) && bpCharsEarly.length > 0
      ? (() => {
          const spId = normalizeSpkTok(
            activeDialogueTurn?.speakerId ||
              activeDialogueTurn?.speakerCharacterId ||
              bpShotForSafeZone?.speakerCharacterId,
          );
          if (spId) {
            const exact = bpCharsEarly.find(
              (c) =>
                normalizeSpkTok(c.characterId) === spId ||
                normalizeSpkTok(c.id) === spId ||
                normalizeSpkTok(c.name) === spId ||
                normalizeSpkTok(c.role) === spId,
            );
            if (exact) return exact;
            if (spId.length >= 3) {
              const fuzzy = bpCharsEarly.find((c) => {
                const toks = [c.characterId, c.id, c.name, c.role].map(normalizeSpkTok).filter(Boolean);
                return toks.some((tk) => tk.includes(spId) || spId.includes(tk));
              });
              if (fuzzy) return fuzzy;
            }
          }
          const speakingMatches = bpCharsEarly.filter(
            (c) => c.action === 'speaking' || c.action === 'talking' || c.action === 'explaining',
          );
          if (speakingMatches.length === 1) return speakingMatches[0];
          const spRole = bpShotForSafeZone?.speaker;
          if (spRole === 'female') {
            const fem = (speakingMatches.length > 0 ? speakingMatches : bpCharsEarly).find(
              (c) =>
                c.appearance?.gender === 'female' ||
                c.voiceProfile === 'female_warm' ||
                c.voiceProfile === 'female_bright' ||
                /female|woman|mom|mother|girl/i.test(String(c.characterPreset || '')),
            );
            if (fem) return fem;
          }
          return speakingMatches[0] || bpCharsEarly[0];
        })()
      : null;
  const resolvedSpeakerTargetPxX: number | null = resolvedActiveSpeakerTarget
    ? (() => {
        const resolveNormX = (v?: number): number | undefined => {
          if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
          if (v >= -1.5 && v <= 1.5) return v * width;
          if (Math.abs(v) <= 100) return (v / 100) * width;
          return v;
        };
        const fx = resolveNormX(resolvedActiveSpeakerTarget.fromX);
        const tx = resolveNormX(resolvedActiveSpeakerTarget.toX);
        if (fx !== undefined && tx !== undefined) {
          return fx + (tx - fx) * Math.max(0, Math.min(1, sceneProgress));
        }
        const explicitX = resolveNormX(resolvedActiveSpeakerTarget.x);
        if (explicitX !== undefined) return explicitX;
        if (resolvedActiveSpeakerTarget.position === 'left') return width * (isPortrait ? 0.28 : 0.24);
        if (resolvedActiveSpeakerTarget.position === 'right') return width * (isPortrait ? 0.72 : 0.76);
        return width * 0.5;
      })()
    : null;
  const isSideBoundComicBubble =
    rawEarlyCaptionVariant === 'comic_bubble' &&
    bpCharsEarly.length >= 2 &&
    resolvedSpeakerTargetPxX !== null &&
    Math.abs(resolvedSpeakerTargetPxX - width * 0.5) > width * 0.08;

  const rawBpCaptionWidth = bpShotForSafeZone?.captionWidth;
  const hasExplicitBpCaptionWidth =
    typeof rawBpCaptionWidth === 'number' && Number.isFinite(rawBpCaptionWidth);
  const baseMaxWidthNorm = hasExplicitBpCaptionWidth
    ? Math.max(0.30, Math.min(0.96, rawBpCaptionWidth))
    : typeof safeZoneOverride?.maxCaptionWidthNorm === 'number' &&
        Number.isFinite(safeZoneOverride.maxCaptionWidthNorm)
      ? Math.max(0.55, Math.min(0.94, safeZoneOverride.maxCaptionWidthNorm))
      : safeLayout.captionMaxWidthNorm;
  const maxWidthNorm =
    isSideBoundComicBubble && !hasExplicitBpCaptionWidth
      ? Math.min(baseMaxWidthNorm, isPortrait ? 0.56 : 0.45)
      : baseMaxWidthNorm;
  const maxBoxWidth = Math.round(width * maxWidthNorm);
  const minBoxWidth = Math.min(
    maxBoxWidth,
    Math.round(
      width *
        (hasExplicitBpCaptionWidth
          ? Math.min(0.40, maxWidthNorm * 0.72)
          : isSideBoundComicBubble
            ? Math.min(0.34, maxWidthNorm * 0.72)
            : safeLayout.captionMinWidthNorm),
    ),
  );
  const minFontPx =
    typeof safeZoneOverride?.minFontPx === 'number' && Number.isFinite(safeZoneOverride.minFontPx)
      ? Math.max(14, Math.min(28, Math.round(safeZoneOverride.minFontPx)))
      : hasDevanagari
        ? 16
        : 18;
  // Aspect-calibrated safe-zone budget for caption box height across 9:16, 4:5, 1:1, and 16:9
  const hasCustomCaptionLayout =
    bpShotForSafeZone?.captionY !== undefined ||
    bpShotForSafeZone?.captionX !== undefined ||
    bpShotForSafeZone?.captionFontSize !== undefined ||
    bpShotForSafeZone?.captionVariant !== undefined;
  const maxSafeBoxHeight = hasCustomCaptionLayout
    ? Math.round(height * safeLayout.captionCustomBoxHeightRatio)
    : Math.round(height * safeLayout.captionSafeBoxHeightRatio);

  ctx.save();
  const ctxWithSpacing = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if (typeof ctxWithSpacing.letterSpacing === 'string') {
    ctxWithSpacing.letterSpacing = '0px';
  }

  type MeasuredWord = { word: TimedWordToken; globalIndex: number; w: number };
  type CaptionLine = { items: MeasuredWord[]; totalW: number };

  let wordGap = Math.round(fontSize * 0.24);
  let pillPadX = Math.round(fontSize * 0.26);
  let pillPadY = Math.round(fontSize * 0.13);
  let boxPadX = Math.round(fontSize * 0.54);
  let lines: CaptionLine[] = [];
  let maxLineW = 0;

  const packBalancedLines = (items: MeasuredWord[], innerMaxW: number, gapPx: number): CaptionLine[] => {
    const singleW =
      items.reduce((acc, it) => acc + it.w, 0) + Math.max(0, items.length - 1) * gapPx;
    if (singleW <= innerMaxW || items.length <= 1) {
      return [{ items, totalW: singleW }];
    }
    // Split into 2 visually balanced lines minimizing the wider line while avoiding dangling Hindi connectors
    const bestSplit = chooseBalancedCaptionLineSplitIndex(
      items.map((it) => ({ text: it.word.text || '', w: it.w })),
      innerMaxW,
      gapPx,
    );
    const line1 = items.slice(0, bestSplit);
    const line2 = items.slice(bestSplit);
    return [
      {
        items: line1,
        totalW: line1.reduce((a, b) => a + b.w, 0) + Math.max(0, line1.length - 1) * gapPx,
      },
      {
        items: line2,
        totalW: line2.reduce((a, b) => a + b.w, 0) + Math.max(0, line2.length - 1) * gapPx,
      },
    ];
  };

  let measuredMaxGlyphH = 0;

  // Measure and auto-shrink rich clause cleanly onto 1–2 balanced lines (with Devanagari overhang safety + 1080x1920 box-height guard)
  const maxAttempts = autoShrinkEnabled ? 8 : 3;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    ctx.font = `800 ${fontSize}px ${STUDIO_FONT_FAMILY}`;
    wordGap = Math.round(fontSize * 0.24);
    pillPadX = Math.round(fontSize * 0.28);
    // Keep vertical padding proportional to glyph height without double-stacking bloat (prevents short Devanagari words from forming circles)
    pillPadY = Math.round(fontSize * (hasDevanagari ? 0.13 : 0.11));
    boxPadX = Math.round(fontSize * 0.54);

    measuredMaxGlyphH = 0;
    const measured: MeasuredWord[] = visibleWords.map((w, idx) => {
      const normalizedText = (w.text || '').normalize('NFC');
      const rawMetrics = ctx.measureText(normalizedText);
      const glyphSpanW =
        typeof rawMetrics.actualBoundingBoxLeft === 'number' &&
        typeof rawMetrics.actualBoundingBoxRight === 'number'
          ? rawMetrics.actualBoundingBoxLeft + rawMetrics.actualBoundingBoxRight
          : 0;
      if (
        typeof rawMetrics.actualBoundingBoxAscent === 'number' &&
        typeof rawMetrics.actualBoundingBoxDescent === 'number'
      ) {
        measuredMaxGlyphH = Math.max(
          measuredMaxGlyphH,
          rawMetrics.actualBoundingBoxAscent + rawMetrics.actualBoundingBoxDescent,
        );
      }
      const textSpanW = Math.max(rawMetrics.width, glyphSpanW);
      const devanagariPad = hasIndicScript(normalizedText) ? Math.ceil(fontSize * 0.14) : 0;
      const proportionalPadX = Math.max(
        pillPadX,
        Math.round(Math.min(fontSize * 0.32, pillPadX + devanagariPad * 0.5)),
      );
      return {
        word: { ...w, text: normalizedText },
        globalIndex: chunkStart + idx,
        w: textSpanW + proportionalPadX * 2 + devanagariPad,
      };
    });

    const innerMaxW = Math.max(60, maxBoxWidth - boxPadX * 2);
    lines = packBalancedLines(measured, innerMaxW, wordGap);
    maxLineW = Math.max(...lines.map((l) => l.totalW));
    const estBoxPadY = Math.round(fontSize * (hasDevanagari ? 0.40 : 0.34));
    const estPillExtraH = hasDevanagari ? Math.max(3, Math.round(fontSize * 0.10)) : 3;
    const estPillH = Math.max(
      fontSize + pillPadY * 2 + estPillExtraH,
      measuredMaxGlyphH > 0 ? Math.ceil(measuredMaxGlyphH) + pillPadY * 2 : 0,
    );
    const estLineGap = Math.round(fontSize * (hasDevanagari ? 0.32 : 0.24));
    const estBoxH = lines.length * estPillH + Math.max(0, lines.length - 1) * estLineGap + estBoxPadY * 2;

    const fitsWidth = maxLineW <= innerMaxW;
    const fitsHeight = !autoShrinkEnabled || estBoxH <= maxSafeBoxHeight;
    if ((fitsWidth && fitsHeight) || fontSize <= minFontPx) {
      break;
    }
    const widthRatio = fitsWidth ? 1 : innerMaxW / Math.max(1, maxLineW);
    const heightRatio = fitsHeight ? 1 : maxSafeBoxHeight / Math.max(1, estBoxH);
    const shrinkFactor = Math.min(0.92, widthRatio, heightRatio);
    fontSize = Math.max(minFontPx, Math.floor(fontSize * shrinkFactor));
  }

  const rawCaptionVariant = bpShotForSafeZone?.captionVariant;
  const captionVariant = rawCaptionVariant
    ? normalizeBlueprintCaptionVariant(rawCaptionVariant)
    : undefined;
  const userPillDesign = normalizeCaptionPillDesign(userCaptionPrefs?.design);
  const userCaptionPosition = normalizeCaptionPillPosition(userCaptionPrefs?.position) || 'bottom';
  const userCaptionYOffsetPct = clampCaptionYOffsetPercent(userCaptionPrefs?.yOffsetPercent);
  const hasCustomUserPosition =
    userCaptionPosition !== 'bottom' || userCaptionYOffsetPct !== 0;
  const captionAlign = bpShotForSafeZone?.captionAlign || 'center';
  const isComicBubble = captionVariant === 'comic_bubble';
  const isMinimalBar = captionVariant === 'minimal_bar';
  const isMinimalTextDesign = userPillDesign === 'minimal_text';
  const isNoneVariant = captionVariant === 'none' || (isMinimalTextDesign && !captionVariant);
  const isCleanSubtitle = captionVariant === 'clean_subtitle';
  const isGlassCinema = captionVariant === 'glass_cinema' || (!captionVariant && userPillDesign === 'glass_cinema');
  const isSolidDarkDesign = userPillDesign === 'solid_dark';
  const isOutlineGoldDesign = userPillDesign === 'outline_gold';
  const isNeonPill = captionVariant === 'neon_pill';

  const baseBoxPadYMult = isNoneVariant ? 0.16 : isComicBubble ? 0.42 : isMinimalBar ? 0.28 : 0.34;
  const boxPadY = Math.round(fontSize * (hasDevanagari ? baseBoxPadYMult * 1.16 : baseBoxPadYMult));
  const pillExtraH = hasDevanagari ? Math.max(3, Math.round(fontSize * 0.10)) : 3;
  const pillH = Math.max(
    fontSize + pillPadY * 2 + pillExtraH,
    measuredMaxGlyphH > 0 ? Math.ceil(measuredMaxGlyphH) + pillPadY * 2 : 0,
  );
  const lineGap = Math.round(fontSize * (hasDevanagari ? 0.32 : 0.24));
  const contentH = lines.length * pillH + Math.max(0, lines.length - 1) * lineGap;
  const boxH = contentH + boxPadY * 2;
  const extraAccentPad = isMinimalBar ? 10 : 0;
  const boxW = Math.min(maxBoxWidth, Math.max(minBoxWidth, maxLineW + boxPadX * 2 + extraAccentPad));

  const explicitRadius = bpShotForSafeZone?.captionBorderRadius;
  const defaultCornerR = isGlassCinema
    ? Math.min(20, Math.round(boxH * 0.24))
    : isCleanSubtitle
      ? Math.min(10, Math.round(boxH * 0.16))
      : isMinimalBar
        ? Math.min(8, Math.round(boxH * 0.14))
        : isComicBubble
          ? Math.min(24, Math.round(boxH * 0.34))
          : isNeonPill
            ? boxH / 2
            : lines.length === 1
              ? boxH / 2
              : Math.min(26, Math.round(boxH * 0.24));
  const cornerR =
    typeof explicitRadius === 'number' && Number.isFinite(explicitRadius)
      ? Math.max(0, Math.min(boxH / 2, explicitRadius))
      : defaultCornerR;

  // Position strictly inside Bottom Caption Safe Zone (y: 81%–90%) by default,
  // OR honor explicit JSON-first `blueprintShot.captionX` (0.08..0.92) and `captionY` (0.10..0.94) when specified!
  // Also auto-detect bottom-zone HUD/UI/footer elements (`y >= 88` in backgroundShapes or props) and lift
  // the bottom caption pill cleanly above them with comfortable padding so HUD & captions never overlap.
  const detectBottomHudTopNorm = (): number | null => {
    if (!bpShotForSafeZone) return null;
    let minTopNorm = 1;
    const hudKeywordRe =
      /\b(hud|hp|health|ammo|armor|shield|score|footer|handle|weapon|minimap|status|xp|stamina|mana|energy|counter|ticker|bar|ui)\b/i;

    const footerUrlRe = /(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:online|com|in|org|net|io|co|app|site)\b|(?:^|\s)@[a-z0-9._-]{2,}\b/i;
    const footerIdRe = /(?:^|[_-])(footer|website|brand_url|url_pill|site_badge|footer_pill|footer_url|footer_handle|handle_pill|brand_handle)(?:$|[_-])/i;

    const inspectBgShape = (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const sh = raw as Record<string, unknown>;
      const kind = String(sh.kind || sh.type || (sh.text ? 'text' : '')).toLowerCase();
      const idOnly = String(sh.id || sh.name || '');
      const textOnly = String(sh.text || '').trim();
      const tagStr = `${idOnly} ${String(sh.label || '')} ${textOnly}`;
      const isHudTagged = hudKeywordRe.test(tagStr);
      const isFooterUrl =
        footerIdRe.test(idOnly) ||
        ((kind === 'badge' || kind === 'text') && textOnly.length > 0 && footerUrlRe.test(textOnly));

      let anchorY: number | null = null;
      let topPct: number | null = null;
      let spanH = 0;

      if (typeof sh.y === 'number' && Number.isFinite(sh.y)) {
        anchorY = sh.y;
        const isNormalizedCoord = anchorY <= 1.5 && (!sh.h || Math.abs(Number(sh.h)) <= 1.5);
        const estDefaultSpan = isNormalizedCoord
          ? kind === 'badge' || isFooterUrl
            ? 0.068
            : kind === 'text'
              ? 0.052
              : 0.06
          : kind === 'badge' || isFooterUrl
            ? 6.8
            : kind === 'text'
              ? 5.2
              : 6;
        spanH =
          typeof sh.h === 'number' && Number.isFinite(sh.h) && Math.abs(sh.h) > 0
            ? Math.max(Math.abs(sh.h), isFooterUrl ? estDefaultSpan : 0)
            : estDefaultSpan;
        // Centered shapes (`text`, `badge`, `rect`, `rounded_rect` in bgShapes) anchor around center Y
        topPct =
          kind === 'text' || kind === 'badge' || isFooterUrl
            ? anchorY - spanH * 0.5
            : anchorY;
      } else if (typeof sh.cy === 'number' && Number.isFinite(sh.cy)) {
        anchorY = sh.cy;
        const rad =
          typeof sh.ry === 'number' && Number.isFinite(sh.ry)
            ? Math.abs(sh.ry)
            : typeof sh.r === 'number' && Number.isFinite(sh.r)
              ? Math.abs(sh.r)
              : 3;
        topPct = sh.cy - rad;
        spanH = rad * 2;
      } else if (
        typeof sh.y1 === 'number' &&
        Number.isFinite(sh.y1) &&
        typeof sh.y2 === 'number' &&
        Number.isFinite(sh.y2)
      ) {
        topPct = Math.min(sh.y1, sh.y2);
        anchorY = topPct;
        spanH = Math.abs(sh.y2 - sh.y1);
      } else if (Array.isArray(sh.points) && sh.points.length > 0) {
        let minPy = Infinity;
        let maxPy = -Infinity;
        for (const pt of sh.points) {
          const py = Array.isArray(pt)
            ? Number(pt[1])
            : pt && typeof pt === 'object'
              ? Number((pt as Record<string, unknown>).y)
              : NaN;
          if (Number.isFinite(py)) {
            if (py < minPy) minPy = py;
            if (py > maxPy) maxPy = py;
          }
        }
        if (Number.isFinite(minPy) && Number.isFinite(maxPy)) {
          topPct = minPy;
          anchorY = minPy;
          spanH = Math.max(0, maxPy - minPy);
        }
      }

      if (anchorY === null || topPct === null) return;
      const anchorNorm = anchorY > 1.5 ? anchorY / 100 : anchorY;
      const spanNorm = spanH > 1.5 ? spanH / 100 : spanH;
      let topNorm = topPct > 1.5 ? topPct / 100 : topPct;
      if (isFooterUrl) {
        // Persistent footer URL pills anchor cleanly around y = 0.935 in `applyAtomicPillTextSafeFit`
        const effectiveCenterNorm = Math.min(anchorNorm, 0.935);
        topNorm = Math.min(topNorm, effectiveCenterNorm - Math.max(0.036, spanNorm * 0.55));
      }
      // Ignore full-height background/sky/ground slabs; only lift for bottom-anchored HUD/UI strips & footer pills
      const isBottomAnchored = isFooterUrl || (anchorNorm >= 0.86 && anchorNorm <= 1.02 && spanNorm <= 0.18);
      const isTaggedBottomHud = isHudTagged && topNorm >= 0.82 && topNorm <= 1.02 && spanNorm <= 0.18;
      if (isBottomAnchored || isTaggedBottomHud) {
        const clampedTop = Math.max(0.74, Math.min(0.95, topNorm));
        if (clampedTop < minTopNorm) minTopNorm = clampedTop;
      }
    };

    if (Array.isArray(bpShotForSafeZone.backgroundShapes)) {
      for (const sh of bpShotForSafeZone.backgroundShapes) {
        inspectBgShape(sh);
      }
    }
    if (Array.isArray(bpShotForSafeZone.layers)) {
      for (const layer of bpShotForSafeZone.layers) {
        if (!layer || !Array.isArray(layer.shapes)) continue;
        for (const sh of layer.shapes) {
          inspectBgShape(sh);
        }
      }
    }

    if (Array.isArray(bpShotForSafeZone.props)) {
      for (const prop of bpShotForSafeZone.props) {
        if (!prop || typeof prop !== 'object') continue;
        const pRec = prop as unknown as Record<string, unknown>;
        const rawY =
          typeof pRec.y === 'number' && Number.isFinite(pRec.y)
            ? pRec.y
            : typeof pRec.fromY === 'number' && Number.isFinite(pRec.fromY)
              ? pRec.fromY
              : null;
        if (rawY === null) continue;
        const yNorm = rawY > 1 ? rawY / 100 : rawY;
        const tagStr = `${String(pRec.id || '')} ${String(pRec.label || '')} ${String(pRec.type || '')}`;
        const isHudTagged = hudKeywordRe.test(tagStr);
        if (yNorm >= 0.88 || (isHudTagged && yNorm >= 0.84)) {
          const propScale = typeof pRec.scale === 'number' && Number.isFinite(pRec.scale) ? pRec.scale : 1;
          const estHalfH = Math.min(0.065, Math.max(0.024, 0.036 * propScale));
          const propTop = Math.max(0.74, Math.min(0.95, yNorm - estHalfH));
          if (propTop < minTopNorm) minTopNorm = propTop;
        }
      }
    }

    return minTopNorm < 0.99 ? minTopNorm : null;
  };

  const detectedBottomHudTopNorm = detectBottomHudTopNorm();
  const hudClearPadPx = Math.max(14, Math.round(height * (isPortrait ? 0.016 : 0.022)));

  const bpCaptionX = bpShotForSafeZone?.captionX;
  const hasExplicitBpCaptionX =
    typeof bpCaptionX === 'number' && Number.isFinite(bpCaptionX);
  const bpCaptionY = bpShotForSafeZone?.captionY;
  const hasExplicitBpCaptionY =
    typeof bpCaptionY === 'number' && Number.isFinite(bpCaptionY);
  const defaultCenterYNorm = safeLayout.captionDefaultCenterYNorm;
  const effectiveCenterYNorm = hasExplicitBpCaptionY
    ? Math.max(0.10, Math.min(0.94, bpCaptionY))
    : typeof safeZoneOverride?.captionYNorm === 'number' && Number.isFinite(safeZoneOverride.captionYNorm)
      ? Math.max(0.81, Math.min(0.90, safeZoneOverride.captionYNorm))
      : defaultCenterYNorm;
  const boxCenterY = height * effectiveCenterYNorm;
  const baseMaxCaptionBottomY = hasVisibleFooterHandle
    ? height * safeLayout.captionMaxBottomWithFooterRatio
    : height * safeLayout.captionMaxBottomNoFooterRatio;
  let maxCaptionBottomY =
    detectedBottomHudTopNorm !== null
      ? Math.min(baseMaxCaptionBottomY, detectedBottomHudTopNorm * height - hudClearPadPx)
      : baseMaxCaptionBottomY;
  if (reservedBottomFooterTopY > height * 0.55) {
    maxCaptionBottomY = Math.min(
      maxCaptionBottomY,
      reservedBottomFooterTopY - Math.max(16, Math.round(height * (safeLayout.isPortrait ? 0.018 : 0.022))),
    );
  }
  const comicTailLen = isComicBubble ? Math.max(12, Math.min(22, fontSize * 0.55)) : 0;
  const rawBoxX = hasExplicitBpCaptionX
    ? width * Math.max(0.08, Math.min(0.92, bpCaptionX)) - boxW / 2
    : isComicBubble && resolvedSpeakerTargetPxX !== null
      ? resolvedSpeakerTargetPxX - boxW / 2
      : (width - boxW) / 2;
  const bubbleMinClampX = isComicBubble ? width * 0.04 : width * 0.02;
  const bubbleMaxClampX = isComicBubble ? width * 0.96 - boxW : width * 0.98 - boxW;
  let boxX = Math.max(bubbleMinClampX, Math.min(bubbleMaxClampX, rawBoxX));
  if (isComicBubble && !hasExplicitBpCaptionX && resolvedSpeakerTargetPxX !== null) {
    // Keep comic_bubble anchored inside the active speaker's half whenever it fits on that half
    const midScreenX = width * 0.5;
    if (resolvedSpeakerTargetPxX > midScreenX + width * 0.04 && boxW <= width * 0.48) {
      const rightHalfFloorX = Math.max(bubbleMinClampX, Math.min(bubbleMaxClampX, midScreenX + 6));
      boxX = Math.max(rightHalfFloorX, boxX);
    } else if (resolvedSpeakerTargetPxX < midScreenX - width * 0.04 && boxW <= width * 0.48) {
      const leftHalfCeilX = Math.max(bubbleMinClampX, Math.min(bubbleMaxClampX, midScreenX - boxW - 6));
      boxX = Math.min(leftHalfCeilX, boxX);
    }
  }
  const rawBoxY = boxCenterY - boxH / 2;
  const maxBoxTopY = Math.max(height * 0.04, maxCaptionBottomY - boxH);

  // When an active diagram or comparison_card is on screen, automatically shift comic_bubble captions
  // cleanly BELOW the card bounding box (`cardBottom + 16px`, strictly above `footerHandle`) so speech bubbles never cover diagram nodes!
  const bpSceneType = bpShotForSafeZone?.sceneType;
  const hasActiveDiagramOrComparison =
    bpSceneType === 'diagram' || bpSceneType === 'comparison_card';
  let minComicCardClearY = height * 0.03 + (isComicBubble ? comicTailLen : 0);
  if (isComicBubble && hudTitleBottomY > 0) {
    // Strictly keep comic_bubble below the top shot title / kicker (`bubbleTop >= hudTitleBottom + 14px`)!
    minComicCardClearY = Math.max(minComicCardClearY, Math.min(maxBoxTopY, hudTitleBottomY + 14));
  }
  if (isComicBubble && hasActiveDiagramOrComparison) {
    const hasBgShapes = Boolean(
      bpShotForSafeZone?.backgroundShapes && bpShotForSafeZone.backgroundShapes.length >= 2,
    );
    const hasTopBgTitle = Boolean(
      bpShotForSafeZone?.backgroundShapes?.some((sh) => {
        const k = sh.kind || sh.type || (sh.text ? 'text' : undefined);
        if (k !== 'text' && k !== 'badge') return false;
        const y = typeof sh.y === 'number' && Number.isFinite(sh.y) ? sh.y : 50;
        return y >= 0 && y <= 30;
      }),
    );
    const estPanelY = isPortrait
      ? hasTopBgTitle
        ? height * 0.278
        : hasBgShapes
          ? height * 0.195
          : height * 0.210
      : hasTopBgTitle
        ? height * 0.235
        : height * 0.185;
    const estCardH =
      bpSceneType === 'diagram'
        ? isPortrait
          ? height * 0.205
          : height * 0.30
        : isPortrait
          ? height * 0.245
          : height * 0.33;
    const estCardBottom = Math.min(height * (isPortrait ? 0.74 : 0.72), estPanelY + estCardH);
    // Only push below card when bubble would otherwise overlap the card band!
    if (rawBoxY < estCardBottom + 16 && rawBoxY + boxH > estPanelY - 12) {
      minComicCardClearY = Math.max(minComicCardClearY, Math.min(maxBoxTopY, estCardBottom + 16));
    }
  }

  const baseDefaultCaptionFloorY = isPortrait ? height * 0.815 : height * 0.805;
  const defaultCaptionFloorY =
    detectedBottomHudTopNorm !== null
      ? Math.min(baseDefaultCaptionFloorY, Math.max(height * 0.64, maxBoxTopY))
      : baseDefaultCaptionFloorY;
  const clampedUserVertical =
    hasCustomUserPosition && !isComicBubble
      ? resolveCaptionVerticalBounds({
          height,
          boxH,
          defaultCenterYNorm,
          position: userCaptionPosition,
          yOffsetPercent: userCaptionYOffsetPct,
          explicitCenterYNorm:
            userCaptionPosition === 'bottom' && hasExplicitBpCaptionY ? bpCaptionY : undefined,
          hudTitleBottomY,
          maxCaptionBottomY,
        })
      : null;
  const boxY = clampedUserVertical
    ? clampedUserVertical.boxY
    : hasExplicitBpCaptionY
      ? Math.max(minComicCardClearY, Math.min(maxBoxTopY, rawBoxY))
      : Math.min(maxBoxTopY, Math.max(Math.max(defaultCaptionFloorY, minComicCardClearY), rawBoxY));

  // High-Contrast Rounded Caption Bar (respects Custom Visual Style captionPillStyle AND all 6 cinema variants)
  const activeCustomStyleObj = scene.scene.customAnim?.cinemaStyleId
    ? getCinemaStyleById(scene.scene.customAnim.cinemaStyleId)
    : null;
  const customPillStyle =
    activeCustomStyleObj && !activeCustomStyleObj.isBuiltIn
      ? parseCustomArtDirectionNote(
          activeCustomStyleObj.artDirectionNote,
          activeCustomStyleObj.atmosphere,
          activeCustomStyleObj.cameraMotion,
        ).captionPillStyle
      : undefined;

  const customBg = bpShotForSafeZone?.captionBgColor;
  const customBorder = bpShotForSafeZone?.captionBorderColor;
  const customText = bpShotForSafeZone?.captionTextColor;
  const customHighlight = bpShotForSafeZone?.captionHighlightColor;

  const isBgHidden =
    customBg === 'none' ||
    customBg === 'transparent' ||
    (isNoneVariant && !customBg);
  const isBorderHidden =
    customBorder === 'none' ||
    customBorder === 'transparent' ||
    ((isNoneVariant || isCleanSubtitle) && !customBorder);

  const accentStrokeColor =
    customBorder && customBorder !== 'none' && customBorder !== 'transparent'
      ? customBorder
      : customHighlight || style.karaokeWordActiveBg || '#F59E0B';

  if (isComicBubble && (!isBgHidden || !isBorderHidden)) {
    // Studio Comic Dialogue Bubble with crisp pointer tail & bold ink border (clamped safely above footerHandle!)
    const bubbleFill = !isBgHidden ? customBg || '#FFFDF5' : 'transparent';
    const bubbleStroke = !isBorderHidden ? customBorder || '#111827' : 'transparent';
    const tailLen = comicTailLen;
    const wouldHitFooter = boxY + boxH + tailLen + 4 > maxCaptionBottomY;
    const tailOnTop = effectiveCenterYNorm > 0.76 || wouldHitFooter;
    // Speaker-Bound Tail Aiming: point comic_bubble tail directly toward the active speaking character's horizontal slot!
    const speakerTargetPxX: number | null = resolvedSpeakerTargetPxX;

    const tailOffsetRatio =
      speakerTargetPxX !== null
        ? Math.max(0.16, Math.min(0.84, (speakerTargetPxX - boxX) / Math.max(1, boxW)))
        : captionAlign === 'left' || (hasExplicitBpCaptionX && (bpCaptionX as number) < 0.42)
          ? 0.24
          : captionAlign === 'right' || (hasExplicitBpCaptionX && (bpCaptionX as number) > 0.58)
            ? 0.76
            : 0.5;
    const tailBaseX = boxX + Math.max(cornerR + 14, Math.min(boxW - cornerR - 14, boxW * tailOffsetRatio));
    const tailHalfW = Math.max(9, Math.min(16, fontSize * 0.36));
    const rawTailTipX =
      speakerTargetPxX !== null
        ? tailBaseX + Math.max(-tailHalfW * 2.2, Math.min(tailHalfW * 2.2, (speakerTargetPxX - tailBaseX) * 0.45))
        : tailBaseX + (tailOffsetRatio < 0.5 ? -tailHalfW * 0.7 : tailOffsetRatio > 0.5 ? tailHalfW * 0.7 : 0);
    const tailTipX = Math.max(width * 0.04, Math.min(width * 0.96, rawTailTipX));
    const tailBaseY = tailOnTop ? boxY : boxY + boxH;
    const rawTailTipY = tailOnTop ? boxY - tailLen : boxY + boxH + tailLen;
    const tailTipY = Math.max(height * 0.025, Math.min(maxCaptionBottomY, rawTailTipY));

    ctx.save();
    if (!isBgHidden) {
      ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 3;
      ctx.shadowOffsetY = 4;
      drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, cornerR);
      ctx.fillStyle = bubbleFill;
      ctx.fill();
      // Pointer tail filled cleanly over edge
      ctx.beginPath();
      ctx.moveTo(tailBaseX - tailHalfW, tailBaseY);
      ctx.quadraticCurveTo(tailBaseX - tailHalfW * 0.2, tailBaseY + (tailOnTop ? -tailLen * 0.45 : tailLen * 0.45), tailTipX, tailTipY);
      ctx.quadraticCurveTo(tailBaseX + tailHalfW * 0.45, tailBaseY + (tailOnTop ? -tailLen * 0.3 : tailLen * 0.3), tailBaseX + tailHalfW, tailBaseY);
      ctx.closePath();
      ctx.fill();
      ctx.shadowColor = 'transparent';
    }
    if (!isBorderHidden) {
      ctx.strokeStyle = bubbleStroke;
      ctx.lineWidth = 3.2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, cornerR);
      ctx.stroke();
      // Seam cover + crisp outline on tail
      if (!isBgHidden) {
        ctx.fillStyle = bubbleFill;
        ctx.beginPath();
        ctx.moveTo(tailBaseX - tailHalfW + 1, tailBaseY + (tailOnTop ? 2 : -2));
        ctx.lineTo(tailBaseX + tailHalfW - 1, tailBaseY + (tailOnTop ? 2 : -2));
        ctx.lineTo(tailTipX, tailTipY);
        ctx.closePath();
        ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(tailBaseX - tailHalfW, tailBaseY);
      ctx.quadraticCurveTo(tailBaseX - tailHalfW * 0.2, tailBaseY + (tailOnTop ? -tailLen * 0.45 : tailLen * 0.45), tailTipX, tailTipY);
      ctx.quadraticCurveTo(tailBaseX + tailHalfW * 0.45, tailBaseY + (tailOnTop ? -tailLen * 0.3 : tailLen * 0.3), tailBaseX + tailHalfW, tailBaseY);
      ctx.stroke();
    }
    ctx.restore();
  } else if (!isBgHidden || !isBorderHidden) {
    ctx.save();
    if (!isBgHidden) {
      ctx.shadowColor = isNeonPill
        ? withAlpha(accentStrokeColor, 0x55 / 255)
        : style.isDark
          ? 'rgba(0,0,0,0.55)'
          : 'rgba(28,25,23,0.16)';
      ctx.shadowBlur = isNeonPill
        ? 8
        : customPillStyle === 'minimal_dark' || isCleanSubtitle || isMinimalBar
          ? 4
          : 6;
      ctx.shadowOffsetY = isNeonPill ? 3 : 5;
      drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, cornerR);
      ctx.fillStyle = customBg
        ? customBg
        : isSolidDarkDesign
          ? 'rgba(8, 10, 16, 0.94)'
          : isOutlineGoldDesign
            ? 'rgba(16, 11, 28, 0.90)'
            : isGlassCinema
              ? 'rgba(10, 14, 26, 0.78)'
              : isNeonPill
                ? 'rgba(9, 11, 22, 0.88)'
                : isCleanSubtitle
                  ? 'rgba(8, 10, 16, 0.72)'
                  : isMinimalBar
                    ? 'rgba(12, 15, 24, 0.76)'
                    : customPillStyle === 'minimal_dark'
                      ? 'rgba(8, 10, 16, 0.92)'
                      : customPillStyle === 'gold_outline'
                        ? 'rgba(16, 11, 28, 0.9)'
                        : style.karaokeCardBg;
      ctx.fill();
      ctx.shadowColor = 'transparent';

      // Subtle top glass specular bevel highlight for `glass_cinema`
      if (isGlassCinema && !isSolidDarkDesign && !isOutlineGoldDesign) {
        const glassSheen = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH * 0.55);
        glassSheen.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
        glassSheen.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
        drawRoundedRectPath(ctx, boxX + 1, boxY + 1, boxW - 2, boxH * 0.52, Math.max(0, cornerR - 1));
        ctx.fillStyle = glassSheen;
        ctx.fill();
      }
    } else {
      drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, cornerR);
    }

    if (isMinimalBar) {
      // Crisp glowing vertical editorial accent bar along left (or right when right-aligned) edge
      const barW = Math.max(4, Math.round(fontSize * 0.15));
      const barX = captionAlign === 'right' ? boxX + boxW - barW : boxX;
      ctx.save();
      ctx.fillStyle = accentStrokeColor;
      ctx.shadowColor = withAlpha(accentStrokeColor, 0x88 / 255);
      ctx.shadowBlur = 4;
      drawRoundedRectPath(ctx, barX, boxY + 3, barW, boxH - 6, barW / 2);
      ctx.fill();
      ctx.restore();
    } else if (!isBorderHidden) {
      ctx.strokeStyle = customBorder
        ? customBorder
        : isOutlineGoldDesign
          ? '#F59E0B'
          : isSolidDarkDesign
            ? 'rgba(255, 255, 255, 0.16)'
            : isNeonPill
              ? accentStrokeColor
              : isGlassCinema
                ? 'rgba(255, 255, 255, 0.22)'
                : customPillStyle === 'gold_outline'
                  ? '#F59E0B'
                  : customPillStyle === 'minimal_dark'
                    ? 'rgba(255, 255, 255, 0.16)'
                    : style.cardBorder;
      ctx.lineWidth =
        isNeonPill || isOutlineGoldDesign || customPillStyle === 'gold_outline' ? 2.5 : 1.6;
      if (isNeonPill) {
        ctx.shadowColor = withAlpha(accentStrokeColor, 0x88 / 255);
        ctx.shadowBlur = 6;
      }
      drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, cornerR);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.font = `800 ${fontSize}px ${STUDIO_FONT_FAMILY}`;
  const firstRowCenterY = boxY + boxPadY + pillH / 2;
  const activeBgFill = customHighlight || (isComicBubble ? '#FACC15' : style.karaokeWordActiveBg);
  const activeTextFill =
    activeBgFill && /^#[0-9a-f]{6}$/i.test(activeBgFill)
      ? (() => {
          const r = parseInt(activeBgFill.slice(1, 3), 16);
          const g = parseInt(activeBgFill.slice(3, 5), 16);
          const b = parseInt(activeBgFill.slice(5, 7), 16);
          return r * 0.299 + g * 0.587 + b * 0.114 > 155 ? '#09090B' : '#FFFFFF';
        })()
      : style.karaokeWordActiveText;
  const isTextPopOnly = isCleanSubtitle || isMinimalBar || isNoneVariant;
  const captionStrokeColor = bpShotForSafeZone?.captionStrokeColor;
  const captionStrokeWidth = bpShotForSafeZone?.captionStrokeWidth;
  const captionTextOutlineEnabled = bpShotForSafeZone?.textOutline === true;
  const baseCaptionTextColor = customText
    ? customText
    : isComicBubble
      ? '#111827'
      : isNoneVariant
        ? '#FFFFFF'
        : style.karaokeWordPast;
  const defaultOutlineSpec =
    resolveTextStrokeSpec({
      fontPx: fontSize,
      textColor: baseCaptionTextColor,
      strokeColor: captionStrokeColor,
      strokeWidth:
        captionStrokeWidth ?? (isNoneVariant ? Math.max(3.6, fontSize * 0.15) : undefined),
      textOutline: captionTextOutlineEnabled,
      autoContrastOnBusyBg: isNoneVariant || isBgHidden || (!style.isDark && isCleanSubtitle),
    }) || undefined;

  lines.forEach((line, lineIdx) => {
    const rowCenterY = firstRowCenterY + lineIdx * (pillH + lineGap);
    const barInsetLeft = isMinimalBar && captionAlign !== 'right' ? 8 : 0;
    const barInsetRight = isMinimalBar && captionAlign === 'right' ? 8 : 0;
    let cursorX =
      captionAlign === 'left'
        ? boxX + boxPadX + barInsetLeft
        : captionAlign === 'right'
          ? boxX + boxW - boxPadX - barInsetRight - line.totalW
          : boxX + (boxW - line.totalW) / 2;

    for (const item of line.items) {
      const isActive = item.globalIndex === activeIdx;
      const isPast = item.globalIndex < activeIdx;
      const wordCenterX = cursorX + item.w / 2;

      if (isActive) {
        const wordSpan = Math.max(0.01, item.word.endNorm - item.word.startNorm);
        const wordLocal = clamp01((sceneProgress - item.word.startNorm) / wordSpan);
        const envBoost = clamp01(audioPulse) * 0.022;
        const popScale = 1 + Math.sin(Math.min(1, wordLocal * 3) * Math.PI) * 0.028 + envBoost;

        ctx.save();
        ctx.translate(wordCenterX, rowCenterY);
        ctx.scale(popScale, popScale);
        if (isTextPopOnly) {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.82)';
          ctx.shadowBlur = isNoneVariant ? 4 : 2;
          ctx.shadowOffsetY = isNoneVariant ? 2 : 1;
          const activePopColor = customHighlight || style.karaokeWordActiveBg || '#FACC15';
          ctx.fillStyle = activePopColor;
          const activePopOutline =
            resolveTextStrokeSpec({
              fontPx: fontSize,
              textColor: activePopColor,
              strokeColor: captionStrokeColor,
              strokeWidth:
                captionStrokeWidth ?? (isNoneVariant ? Math.max(3.6, fontSize * 0.15) : undefined),
              textOutline: captionTextOutlineEnabled,
              autoContrastOnBusyBg: isNoneVariant || isBgHidden || (!style.isDark && isCleanSubtitle),
            }) || undefined;
          drawOpticallyCenteredText(ctx, item.word.text, 0, 0, undefined, activePopOutline);
        } else {
          const pw = item.w;
          const ph = pillH;
          const activePillRadius = isComicBubble
            ? Math.min(10, Math.round(ph * 0.26))
            : Math.min(9, Math.round(ph * 0.20), Math.round(pw * 0.18));
          ctx.shadowColor = isComicBubble
            ? 'rgba(15, 23, 42, 0.16)'
            : customHighlight
              ? withAlpha(customHighlight, 0x77 / 255)
              : 'rgba(251, 191, 36, 0.45)';
          ctx.shadowBlur = isComicBubble ? 0 : 4 + clamp01(audioPulse) * 3;
          drawRoundedRectPath(ctx, -pw / 2, -ph / 2, pw, ph, activePillRadius);
          ctx.fillStyle = activeBgFill;
          ctx.fill();
          ctx.shadowBlur = 0;

          ctx.fillStyle = activeTextFill;
          const activePillOutline =
            captionStrokeColor || captionStrokeWidth
              ? resolveTextStrokeSpec({
                  fontPx: fontSize,
                  textColor: activeTextFill,
                  strokeColor: captionStrokeColor,
                  strokeWidth: captionStrokeWidth,
                }) || undefined
              : undefined;
          drawOpticallyCenteredText(ctx, item.word.text, 0, 0, undefined, activePillOutline);
        }
        ctx.restore();
      } else {
        ctx.save();
        if (isBgHidden || isNoneVariant) {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
          ctx.shadowBlur = isNoneVariant ? 4 : 2;
          ctx.shadowOffsetY = isNoneVariant ? 2 : 1;
        }
        ctx.fillStyle = customText
          ? customText
          : isComicBubble
            ? isPast
              ? '#111827'
              : '#374151'
            : isNoneVariant
              ? '#FFFFFF'
              : isPast
                ? style.karaokeWordPast
                : style.karaokeWordFuture;
        if ((customText || isNoneVariant) && !isPast) {
          ctx.globalAlpha *= isNoneVariant ? 0.94 : 0.86;
        }
        drawOpticallyCenteredText(ctx, item.word.text, wordCenterX, rowCenterY, undefined, defaultOutlineSpec);
        ctx.restore();
      }

      cursorX += item.w + wordGap;
    }
  });

  ctx.restore();
}

// ---------- Dynamic Scene Layouts (Upgrade #11: Split Compare ❌ vs ✅ & 1-2-3 Bullet Cards) ----------

function extractSplitCompareSides(scene: CompiledTimelineScene): { leftText: string; rightText: string } {
  const raw = (scene.cleanCaption || scene.cleanNarration || '').trim();
  const vsMatch = raw.split(/\s+(?:vs\.?|versus|बनाम|नहीं बल्कि|की जगह|या)\s+|\s*[|→➜]\s*/i);
  if (vsMatch.length >= 2 && vsMatch[0].trim() && vsMatch[1].trim()) {
    return {
      leftText: vsMatch[0].trim().slice(0, 44),
      rightText: vsMatch[1].trim().slice(0, 44),
    };
  }
  const sentences = (scene.cleanNarration || raw)
    .split(/[।.!?\n,]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3);
  if (sentences.length >= 2) {
    return {
      leftText: sentences[0].slice(0, 44),
      rightText: sentences[1].slice(0, 44),
    };
  }
  return {
    leftText: 'सामान्य गलती',
    rightText: raw.slice(0, 44) || 'सही तरीका',
  };
}

function drawSplitCompareLayout(opts: {
  ctx: CanvasRenderingContext2D;
  scene: CompiledTimelineScene;
  style: ThemeVisualStyle;
  width: number;
  height: number;
  centerY: number;
  localSec: number;
  hasAiImage: boolean;
}): void {
  const { ctx, scene, style, width, height, centerY, localSec, hasAiImage } = opts;
  const isPortrait = height > width * 1.1;
  const { leftText, rightText } = extractSplitCompareSides(scene);

  const areaW = width * (isPortrait ? 0.88 : 0.78);
  const gap = Math.round(areaW * 0.045);
  const cardW = (areaW - gap) / 2;
  const cardH = Math.round(isPortrait ? height * 0.24 : height * 0.34);
  const leftPop = Math.max(0.01, springPop(localSec, 0.05));
  const rightPop = Math.max(0.01, springPop(localSec, 0.22));
  const textSize = Math.round(Math.min(cardW * 0.088, cardH * 0.135));
  const badgeSize = Math.round(textSize * 0.78);

  const drawSide = (
    cx: number,
    cy: number,
    pop: number,
    label: string,
    body: string,
    accentHex: string,
    iconChar: string,
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pop, pop);

    ctx.shadowColor = style.isDark || hasAiImage ? 'rgba(0,0,0,0.45)' : 'rgba(28,25,23,0.14)';
    ctx.shadowBlur = 6;
    drawRoundedRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 26);
    ctx.fillStyle = style.isDark || hasAiImage ? 'rgba(10, 15, 28, 0.84)' : style.cardBg;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = withAlpha(accentHex, 0x99 / 255);
    ctx.lineWidth = 3;
    ctx.stroke();

    // Top circular badge
    const iconR = Math.round(cardH * 0.14);
    const iconY = -cardH * 0.26;
    ctx.fillStyle = withAlpha(accentHex, 0x24 / 255);
    ctx.beginPath();
    ctx.arc(0, iconY, iconR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.font = `800 ${Math.round(iconR * 1.05)}px ${STUDIO_FONT_FAMILY}`;
    ctx.fillStyle = accentHex;
    drawOpticallyCenteredText(ctx, iconChar, 0, iconY);

    // Label pill
    ctx.font = `800 ${badgeSize}px ${STUDIO_FONT_FAMILY}`;
    ctx.fillStyle = accentHex;
    drawOpticallyCenteredText(ctx, label, 0, -cardH * 0.04, cardW * 0.84);

    // Wrapped Body
    ctx.font = `700 ${textSize}px ${STUDIO_FONT_FAMILY}`;
    ctx.fillStyle = style.ink;
    const lines = wrapPosterLines(ctx, body, cardW * 0.82, 3);
    const lineH = Math.round(textSize * 1.32);
    const startY = cardH * 0.18 - ((lines.length - 1) * lineH) / 2;
    lines.forEach((ln, i) => {
      drawOpticallyCenteredText(ctx, ln, 0, startY + i * lineH, cardW * 0.86);
    });

    ctx.restore();
  };

  const leftCx = width / 2 - cardW / 2 - gap / 2;
  const rightCx = width / 2 + cardW / 2 + gap / 2;
  drawSide(leftCx, centerY, leftPop, 'गलत / AVOID', leftText, '#F43F5E', '✕');
  drawSide(rightCx, centerY, rightPop, 'सही / RIGHT', rightText, '#10B981', '✓');
}

function extractBulletPoints(scene: CompiledTimelineScene): string[] {
  // 1. Prefer explicit structured items from blueprintShot or customDirective
  const explicitItems = (
    scene.scene.customAnim?.blueprintShot?.items ||
    scene.scene.customAnim?.customDirective?.items ||
    []
  )
    .map((s) => String(s || '').trim())
    .filter((s) => s.length >= 2);
  if (explicitItems.length >= 2) {
    return explicitItems.slice(0, 4).map((s) => s.slice(0, 68));
  }

  // 2. Only split into multi-item bullets when explicit newlines, bullet markers, or semicolons exist.
  //    NEVER chop a single sentence into 3 arbitrary word fragments!
  const rawSource = (scene.scene.narration || scene.cleanNarration || scene.cleanCaption || '').trim();
  const explicitDelimited = rawSource
    .split(/\r?\n+|(?:\s*[•·]\s*)|;+/)
    .map((s) => s.replace(/^\s*(?:[-*]|\d+[.)])\s*/, '').trim())
    .filter((s) => s.length >= 4);
  if (explicitDelimited.length >= 2) {
    return explicitDelimited.slice(0, 4).map((s) => s.slice(0, 68));
  }

  // 3. Single sentence fallback: return as ONE clean narrative card (no fake 1/2/3 chopping)
  const cleanSingle = (scene.cleanNarration || scene.cleanCaption || scene.cleanKicker || '').trim();
  return cleanSingle ? [cleanSingle] : [];
}

function drawBulletList123Layout(opts: {
  ctx: CanvasRenderingContext2D;
  scene: CompiledTimelineScene;
  style: ThemeVisualStyle;
  width: number;
  height: number;
  centerY: number;
  localSec: number;
  hasAiImage: boolean;
}): void {
  const { ctx, scene, style, width, height, centerY, localSec, hasAiImage } = opts;
  const isPortrait = height > width * 1.1;
  const points = extractBulletPoints(scene);
  if (points.length === 0) return;

  const cardW = width * (isPortrait ? 0.84 : 0.72);

  // Single-sentence clean narrative card (never draw broken 1. / 2. / 3. boxes for one sentence)
  if (points.length === 1) {
    const prog = clamp01((localSec - 0.05) / 0.34);
    const eased = easeOutCubic(prog);
    if (prog <= 0.01) return;

    const fontSize = Math.round(
      Math.min(isPortrait ? width * 0.044 : height * 0.044, cardW * 0.054),
    );
    ctx.save();
    ctx.globalAlpha = eased;
    ctx.font = `700 ${fontSize}px ${STUDIO_FONT_FAMILY}`;
    const maxLineW = cardW - Math.round(fontSize * 2.4);
    const words = points[0].split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const candidate = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(candidate).width <= maxLineW || !cur) {
        cur = candidate;
      } else {
        lines.push(cur);
        cur = w;
        if (lines.length >= 3) break;
      }
    }
    if (cur && lines.length < 4) lines.push(cur);

    const cardIndic = computeIndicVerticalMetrics(points[0], fontSize, { baseLineHeightMult: 1.42 });
    const lineH = cardIndic.lineHeight;
    const cardH = Math.max(
      Math.round(fontSize * (cardIndic.isIndic ? 3.55 : 3.1)),
      lines.length * lineH + Math.round(fontSize * (cardIndic.isIndic ? 1.95 : 1.6)),
    );
    const rx = width / 2 - cardW / 2;
    const ry = centerY - cardH / 2 + (1 - eased) * 24;

    ctx.shadowColor = style.isDark || hasAiImage ? 'rgba(0,0,0,0.42)' : 'rgba(28,25,23,0.12)';
    ctx.shadowBlur = 6;
    drawRoundedRectPath(ctx, rx, ry, cardW, cardH, 22);
    ctx.fillStyle = style.isDark || hasAiImage ? 'rgba(10, 15, 28, 0.86)' : style.cardBg;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = style.cardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Top accent bar
    drawRoundedRectPath(ctx, rx + cardW * 0.36, ry + 12, cardW * 0.28, 5, 3);
    ctx.fillStyle = style.accent;
    ctx.fill();

    ctx.fillStyle = style.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textBlockH = (lines.length - 1) * lineH;
    const firstLineY = ry + cardH / 2 - textBlockH / 2 + 6;
    lines.forEach((ln, i) => {
      ctx.fillText(ln, width / 2, firstLineY + i * lineH, maxLineW);
    });
    ctx.restore();
    return;
  }

  const rowH = Math.round(isPortrait ? height * 0.078 : height * 0.105);
  const rowGap = Math.round(rowH * 0.24);
  const totalH = points.length * rowH + (points.length - 1) * rowGap;
  const startY = centerY - totalH / 2;
  const fontSize = Math.round(Math.min(rowH * 0.36, cardW * 0.046));

  points.forEach((pt, idx) => {
    const delay = 0.05 + idx * 0.24;
    const prog = clamp01((localSec - delay) / 0.34);
    const eased = easeOutCubic(prog);
    if (prog <= 0.01) return;

    const slideX = (1 - eased) * 56;
    const rx = width / 2 - cardW / 2 + slideX;
    const ry = startY + idx * (rowH + rowGap);

    ctx.save();
    ctx.globalAlpha = eased;
    ctx.shadowColor = style.isDark || hasAiImage ? 'rgba(0,0,0,0.42)' : 'rgba(28,25,23,0.12)';
    ctx.shadowBlur = 6;
    drawRoundedRectPath(ctx, rx, ry, cardW, rowH, 20);
    ctx.fillStyle = style.isDark || hasAiImage ? 'rgba(10, 15, 28, 0.84)' : style.cardBg;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = style.cardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Number badge
    const badgeR = Math.round(rowH * 0.3);
    const badgeCx = rx + badgeR + Math.round(rowH * 0.28);
    const badgeCy = ry + rowH / 2;
    ctx.fillStyle = style.accent;
    ctx.beginPath();
    ctx.arc(badgeCx, badgeCy, badgeR, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `800 ${Math.round(badgeR * 1.1)}px ${STUDIO_FONT_FAMILY}`;
    ctx.fillStyle = style.isDark || hasAiImage ? '#040812' : '#FFFFFF';
    drawOpticallyCenteredText(ctx, String(idx + 1), badgeCx, badgeCy);

    // Bullet text (left-aligned with Devanagari optical baseline)
    ctx.font = `700 ${fontSize}px ${STUDIO_FONT_FAMILY}`;
    ctx.fillStyle = style.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const textX = badgeCx + badgeR + Math.round(fontSize * 0.65);
    const maxTextW = rx + cardW - textX - Math.round(fontSize * 0.7);
    ctx.fillText(pt, textX, badgeCy + fontSize * 0.04, maxTextW);

    ctx.restore();
  });
}

// ---------- Upgrade #11: Animated 3.5s End-Screen Outro CTA Card ----------

export const OUTRO_DURATION_SEC = 3.5;

function drawAnimatedOutroEndScreen(opts: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  outroLocalSec: number;
  globalTimeSec: number;
  theme: BrowserMotionThemeId;
  brand: CreatorBrandProfile;
  logoImage: HTMLImageElement | null;
  bgImage: HTMLImageElement | null;
  audioPulse: number;
  styleVariant?: VideoStyleVariant;
}): void {
  const {
    ctx,
    width,
    height,
    outroLocalSec,
    globalTimeSec,
    theme,
    brand,
    logoImage,
    bgImage,
    audioPulse,
    styleVariant,
  } = opts;
  const isPortrait = height > width * 1.1;
  const isVedic = brand.visualPreset === 'vedic_astrology';
  const hasAiImage = Boolean(bgImage && bgImage.naturalWidth > 0);
  const style = getThemeStyle(theme, 'cta', hasAiImage, styleVariant);
  const enter = easeOutCubic(clamp01(outroLocalSec / 0.45));

  draw25DImageAndAtmosphere(
    ctx,
    theme,
    style,
    width,
    height,
    globalTimeSec,
    clamp01(outroLocalSec / OUTRO_DURATION_SEC),
    'zoom_in',
    bgImage,
    isVedic,
    audioPulse,
  );

  // Elegant radial spotlight behind brand emblem
  const minDim = Math.min(width, height);
  const spot = ctx.createRadialGradient(
    width / 2,
    height * 0.4,
    minDim * 0.04,
    width / 2,
    height * 0.4,
    minDim * 0.56,
  );
  spot.addColorStop(0, withAlpha(style.accent, 0.208));
  spot.addColorStop(1, 'transparent');
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.globalAlpha = enter;

  // Brand Emblem Ring + Logo
  const emblemY = isPortrait ? height * 0.34 : height * 0.36;
  const emblemR = Math.round(minDim * 0.145);
  const pulseR = emblemR * (1 + Math.sin(globalTimeSec * 4.2) * 0.04 + audioPulse * 0.04);

  ctx.strokeStyle = withAlpha(style.accent, 0x88 / 255);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(width / 2, emblemY, pulseR + 14, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = style.pillBg;
  ctx.beginPath();
  ctx.arc(width / 2, emblemY, emblemR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = style.accent;
  ctx.lineWidth = 5;
  ctx.stroke();

  const effectiveOutroBrandName = resolveEffectiveBrandText(brand);
  if (brand.hideBrandBadge !== true && logoImage && logoImage.naturalWidth > 0) {
    const innerR = emblemR - 6;
    ctx.save();
    ctx.beginPath();
    ctx.arc(width / 2, emblemY, innerR, 0, Math.PI * 2);
    ctx.clip();
    const imgRatio = logoImage.naturalWidth / Math.max(1, logoImage.naturalHeight);
    const box = innerR * 2;
    const drawW = imgRatio >= 1 ? box * imgRatio : box;
    const drawH = imgRatio >= 1 ? box : box / Math.max(0.01, imgRatio);
    ctx.drawImage(
      logoImage,
      width / 2 - drawW / 2,
      emblemY - drawH / 2,
      drawW,
      drawH,
    );
    ctx.restore();
  } else if (effectiveOutroBrandName) {
    const initial = effectiveOutroBrandName.charAt(0).toUpperCase();
    ctx.font = `800 ${Math.round(emblemR * 0.9)}px ${STUDIO_FONT_FAMILY}`;
    ctx.fillStyle = style.accent;
    drawOpticallyCenteredText(ctx, initial, width / 2, emblemY);
  }

  // Brand Name Headline (never force-render a hardcoded fallback when cleared or hidden)
  const nameY = emblemY + emblemR + Math.round(minDim * 0.095);
  if (effectiveOutroBrandName) {
    const nameSize = Math.round(minDim * 0.068);
    ctx.font = `800 ${nameSize}px ${STUDIO_FONT_FAMILY}`;
    ctx.fillStyle = style.ink;
    drawOpticallyCenteredText(
      ctx,
      effectiveOutroBrandName,
      width / 2,
      nameY,
      width * 0.86,
    );
  }

  // Pulsing Subscribe / Follow CTA Button
  const btnY = nameY + Math.round(minDim * 0.13);
  const btnScale = 1 + Math.sin(globalTimeSec * 5.2) * 0.035;
  const ctaButtonText = isVedic
    ? 'सब्सक्राइब और फॉलो करें  •  जुड़ें'
    : 'SUBSCRIBE  •  FOLLOW FOR MORE';
  const btnFont = Math.round(minDim * 0.036);

  ctx.save();
  ctx.translate(width / 2, btnY);
  ctx.scale(btnScale, btnScale);
  drawPill(ctx, {
    text: ctaButtonText,
    centerX: 0,
    centerY: 0,
    font: `800 ${btnFont}px ${STUDIO_FONT_FAMILY}`,
    textColor: style.isDark || hasAiImage ? '#040812' : '#FFFFFF',
    bgColor: style.accent,
    padX: Math.round(btnFont * 1.15),
    padY: Math.round(btnFont * 0.42),
    maxWidth: width * 0.82,
    shadowColor: withAlpha(style.accent, 0x66 / 255),
    disableViewportClamp: true,
  });
  ctx.restore();

  // Website CTA Badge
  const siteCta = resolveEffectiveFooterText(brand);
  if (siteCta) {
    const siteY = btnY + Math.round(minDim * 0.125);
    const siteFont = Math.round(minDim * 0.03);
    drawPill(ctx, {
      text: siteCta,
      centerX: width / 2,
      centerY: siteY,
      font: `700 ${siteFont}px ${STUDIO_FONT_FAMILY}`,
      textColor: style.pillText,
      bgColor: style.pillBg,
      borderColor: style.accent,
      borderWidth: 2,
      padX: Math.round(siteFont * 1.0),
      padY: Math.round(siteFont * 0.34),
      maxWidth: width * 0.84,
    });
  }

  ctx.restore();
}

// ---------- Upgrade #12: Scrolling Bottom Ticker & Periodic Lower-Third Handle ----------

function drawScrollingTickerBar(opts: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  tickerText: string;
  timeSec: number;
  style: ThemeVisualStyle;
}): void {
  const { ctx, width, height, tickerText, timeSec, style } = opts;
  const clean = tickerText.trim();
  if (!clean) return;

  const tickerHasIndic = hasIndicScript(clean);
  const barH = Math.max(
    tickerHasIndic ? 44 : 36,
    Math.round(Math.min(width, height) * (tickerHasIndic ? 0.052 : 0.044)),
  );
  const y = height - barH;

  ctx.save();
  ctx.fillStyle = style.isDark ? 'rgba(4, 8, 18, 0.92)' : 'rgba(28, 25, 23, 0.92)';
  ctx.fillRect(0, y, width, barH);
  ctx.fillStyle = style.accent;
  ctx.fillRect(0, y, width, 2);

  const fontSize = Math.round(barH * (tickerHasIndic ? 0.45 : 0.52));
  ctx.font = `700 ${fontSize}px ${STUDIO_FONT_FAMILY}`;
  const segment = `${clean}    ✦    `;
  const segW = Math.max(120, ctx.measureText(segment).width);
  const scrollPx = (timeSec * 105) % segW;

  ctx.fillStyle = '#FFFDF8';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const cy = y + barH / 2 + fontSize * 0.04;

  for (let drawX = -scrollPx; drawX < width + segW; drawX += segW) {
    ctx.fillText(segment, drawX, cy);
  }
  ctx.restore();
}

function drawPeriodicLowerThird(opts: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timeSec: number;
  brand: CreatorBrandProfile;
  style: ThemeVisualStyle;
  hasTicker: boolean;
  isBlueprint2d?: boolean;
  hasBlueprintCharacters?: boolean;
}): void {
  const {
    ctx,
    width,
    height,
    timeSec,
    brand,
    style,
    hasTicker,
    isBlueprint2d = false,
    hasBlueprintCharacters = false,
  } = opts;
  // Appears smoothly for 4.2s every 14s (starting at t = 1.8s)
  const cycle = (timeSec - 1.8) % 14;
  if (timeSec < 1.8 || cycle < 0 || cycle > 4.2) return;

  // On blueprint_2d shots with both characters and a ticker, suppress lower-third
  // so it never overlaps character name pills (<= 76.1%) or lifted ticker captions (>= 79.1%).
  if (isBlueprint2d && hasBlueprintCharacters && hasTicker) return;

  const enter = easeOutCubic(clamp01(cycle / 0.45));
  const exit = 1 - easeOutCubic(clamp01((cycle - 3.6) / 0.6));
  const visibility = Math.min(enter, exit);
  if (visibility <= 0.01) return;

  const handle = resolveEffectiveBrandText(brand);
  if (!handle) return;
  const sub = resolveEffectiveFooterText(brand).slice(0, 34);
  const minDim = Math.min(width, height);
  const titleFs = Math.round(minDim * (isBlueprint2d ? 0.020 : 0.025));
  const subFs = Math.round(minDim * (isBlueprint2d ? 0.016 : 0.019));

  ctx.save();
  ctx.globalAlpha = visibility;
  ctx.font = `800 ${titleFs}px ${STUDIO_FONT_FAMILY}`;
  const w1 = ctx.measureText(handle).width;
  ctx.font = `600 ${subFs}px ${STUDIO_FONT_FAMILY}`;
  const w2 = ctx.measureText(sub).width;
  const padX = Math.round(titleFs * 0.85);
  const boxW = Math.min(width * 0.56, Math.max(w1, w2) + padX * 2 + 12);
  const boxH = Math.round(titleFs * (isBlueprint2d ? 2.15 : 2.55));

  const slideX = Math.round(width * 0.04) - (1 - visibility) * 60;
  // On blueprint_2d shots, shift cleanly below the Character Stage (<= 76.1%) and above captions (>= 81.2%)
  const boxY = isBlueprint2d
    ? Math.round(height * 0.772)
    : Math.round(height * (hasTicker ? 0.655 : 0.675));

  drawRoundedRectPath(ctx, slideX, boxY, boxW, boxH, 14);
  ctx.fillStyle = style.pillBg;
  ctx.fill();
  ctx.strokeStyle = style.pillBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Left accent bar
  drawRoundedRectPath(ctx, slideX, boxY, 6, boxH, 3);
  ctx.fillStyle = style.accent;
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${titleFs}px ${STUDIO_FONT_FAMILY}`;
  ctx.fillStyle = style.pillText;
  ctx.fillText(handle, slideX + padX + 4, boxY + boxH * 0.36, boxW - padX * 2);

  ctx.font = `600 ${subFs}px ${STUDIO_FONT_FAMILY}`;
  ctx.fillStyle = style.accent;
  ctx.fillText(sub, slideX + padX + 4, boxY + boxH * 0.72, boxW - padX * 2);

  ctx.restore();
}

// ---------- Single Scene Visual Layer (Composable for 0.35s Cross-Scene Transitions) ----------

// ---------- 4-Mode Auto-Cinema-Mix Canvas Renderers (Mode B / Mode C / Mode D) ----------

/**
 * Mode D1: Pure 2D-Canvas 3D Perspective Cosmic Space Fly-Through
 * Renders 3D starfield depth fly-through, volumetric nebula, tilted 3D Saturn rings
 * with front/back sphere occlusion, and glowing orbiting planets — 100% mobile WebCodecs safe.
 */
function drawCinema3dCosmicSpaceStage(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  globalSec: number;
  localSec: number;
  sceneProgress: number;
  isHookShot: boolean;
  bgImage: HTMLImageElement | null;
  palette: VedicTopicPalette;
  voiceEnergy: number;
  sceneText: string;
}): void {
  const {
    ctx,
    width,
    height,
    globalSec,
    localSec,
    sceneProgress,
    isHookShot,
    bgImage,
    palette,
    voiceEnergy,
    sceneText,
  } = params;
  const minDim = Math.min(width, height);
  const cx = width * 0.5;
  const cy = height > width * 1.1 ? height * 0.415 : height * 0.455;

  // Hook Shot 1: dramatic 1.15x opener scale pulse settling smoothly to 1.02x
  const hookZoom = isHookShot
    ? 1.15 - easeOutCubic(Math.min(1, localSec / 2.2)) * 0.13
    : 1.0 + sceneProgress * 0.055;
  const camDriftX = Math.sin(globalSec * 0.42) * width * 0.022;
  const camDriftY = Math.cos(globalSec * 0.34) * height * 0.014;

  ctx.save();
  // Deep cosmic gradient base matched to topic palette
  const bg = ctx.createRadialGradient(cx, cy * 0.9, minDim * 0.06, cx, cy, Math.max(width, height) * 0.88);
  bg.addColorStop(0, palette.bgMid);
  bg.addColorStop(0.55, palette.bgTop);
  bg.addColorStop(1, '#03050C');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle layered custom cosmic AI backdrop behind 3D starfield & tilted Saturn rings (watermark-safe crop)
  if (bgImage && bgImage.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = 0.44;
    drawWatermarkSafeCoverImage(
      ctx,
      bgImage,
      width,
      height,
      1.08 + sceneProgress * 0.06,
      camDriftX * 0.35,
      camDriftY * 0.35,
    );
    ctx.globalAlpha = 1;
    const cosmicScrim = ctx.createRadialGradient(cx, cy, minDim * 0.14, cx, cy, Math.max(width, height) * 0.78);
    cosmicScrim.addColorStop(0, 'rgba(6, 9, 22, 0.25)');
    cosmicScrim.addColorStop(0.65, 'rgba(5, 7, 18, 0.56)');
    cosmicScrim.addColorStop(1, 'rgba(3, 5, 12, 0.86)');
    ctx.fillStyle = cosmicScrim;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  ctx.translate(cx + camDriftX, cy + camDriftY);
  ctx.scale(hookZoom, hookZoom);

  // Volumetric Nebula clouds reacting gently to speaker RMS energy
  const nebulaBoost = 1 + voiceEnergy * 0.28;
  const neb1 = ctx.createRadialGradient(-minDim * 0.18, -minDim * 0.12, 8, -minDim * 0.14, -minDim * 0.1, minDim * 0.52 * nebulaBoost);
  neb1.addColorStop(0, palette.glowRgba);
  neb1.addColorStop(0.5, palette.softWashRgba);
  neb1.addColorStop(1, 'transparent');
  ctx.fillStyle = neb1;
  ctx.beginPath();
  ctx.arc(-minDim * 0.14, -minDim * 0.1, minDim * 0.52 * nebulaBoost, 0, Math.PI * 2);
  ctx.fill();

  // 3D Perspective Starfield Fly-Through (110 stars projecting forward along Z-axis)
  const starCount = 110;
  const fov = minDim * 0.72;
  for (let i = 0; i < starCount; i++) {
    const seedA = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    const seedB = Math.sin(i * 269.5 + 183.3) * 43758.5453;
    const sx = ((seedA - Math.floor(seedA)) * 2 - 1) * width * 0.85;
    const sy = ((seedB - Math.floor(seedB)) * 2 - 1) * height * 0.85;
    const zBase = ((i * 0.091 + 0.15) % 1.0);
    const z = 1.0 - ((zBase + globalSec * 0.16) % 0.96);
    const persp = fov / (z * fov + 90);
    const px = sx * persp;
    const py = sy * persp;
    if (Math.abs(px) > width * 0.65 || Math.abs(py) > height * 0.65) continue;

    const starR = Math.max(0.7, (1.15 - z) * 2.6);
    const alpha = Math.min(0.95, (1.0 - z) * 0.9 + 0.12);
    ctx.fillStyle = i % 5 === 0 ? palette.secondary : `rgba(255, 250, 240, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(px, py, starR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Concentric 3D Tilted Orbital Rings
  const orbitTilt = 0.36;
  const ringRadii = [minDim * 0.24, minDim * 0.34, minDim * 0.44];
  ringRadii.forEach((rx, rIdx) => {
    const ry = rx * orbitTilt;
    ctx.save();
    ctx.rotate(-0.18 + rIdx * 0.06);
    ctx.strokeStyle = rIdx === 1 ? palette.ringStroke : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = rIdx === 1 ? 1.8 : 1.1;
    ctx.setLineDash(rIdx === 2 ? [6, 8] : []);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  });

  // Hero 3D Ringed Saturn / Celestial Planet with Proper Back-Ring -> Sphere -> Front-Ring Occlusion
  const isSaturnFocused = /शनि|राहु|केतु|saturn|shani|rahu/i.test(sceneText);
  const planetR = minDim * (0.125 + voiceEnergy * 0.012);
  const ringTiltAngle = -0.34 + Math.sin(globalSec * 0.5) * 0.04;
  const ringOuterX = planetR * 2.35;
  const ringOuterY = planetR * 0.62;

  // Back half of Saturn rings
  ctx.save();
  ctx.rotate(ringTiltAngle);
  for (let band = 0; band < 3; band++) {
    const scale = 1 - band * 0.13;
    ctx.strokeStyle =
      band === 0
        ? isSaturnFocused
          ? 'rgba(199,210,254,0.62)'
          : 'rgba(253,230,138,0.62)'
        : 'rgba(245,158,11,0.34)';
    ctx.lineWidth = Math.max(2, planetR * (0.12 - band * 0.025));
    ctx.beginPath();
    ctx.ellipse(0, 0, ringOuterX * scale, ringOuterY * scale, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Voice-Reactive Planetary Corona Glow
  const coronaR = planetR * (1.85 + voiceEnergy * 0.45);
  const corona = ctx.createRadialGradient(0, 0, planetR * 0.65, 0, 0, coronaR);
  corona.addColorStop(0, palette.glowRgba);
  corona.addColorStop(0.55, palette.softWashRgba);
  corona.addColorStop(1, 'transparent');
  ctx.fillStyle = corona;
  ctx.beginPath();
  ctx.arc(0, 0, coronaR, 0, Math.PI * 2);
  ctx.fill();

  // Shaded 3D Planet Sphere
  const sphereGrad = ctx.createRadialGradient(
    -planetR * 0.34,
    -planetR * 0.32,
    planetR * 0.12,
    0,
    0,
    planetR * 1.08,
  );
  if (isSaturnFocused) {
    sphereGrad.addColorStop(0, '#E2E8F0');
    sphereGrad.addColorStop(0.42, '#818CF8');
    sphereGrad.addColorStop(0.82, '#1E1B4B');
    sphereGrad.addColorStop(1, '#090D1F');
  } else {
    sphereGrad.addColorStop(0, '#FEF9C3');
    sphereGrad.addColorStop(0.4, palette.primary);
    sphereGrad.addColorStop(0.82, '#78350F');
    sphereGrad.addColorStop(1, '#1A0B07');
  }
  ctx.fillStyle = sphereGrad;
  ctx.beginPath();
  ctx.arc(0, 0, planetR, 0, Math.PI * 2);
  ctx.fill();

  // Subtle Atmospheric Banding clipped inside sphere
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, planetR, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = planetR * 0.12;
  for (let b = -2; b <= 2; b++) {
    ctx.beginPath();
    ctx.ellipse(0, b * planetR * 0.28, planetR * 1.15, planetR * 0.16, -0.15, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Front half of Saturn rings (occludes the planet cleanly for true 3D depth)
  ctx.save();
  ctx.rotate(ringTiltAngle);
  for (let band = 0; band < 3; band++) {
    const scale = 1 - band * 0.13;
    ctx.strokeStyle =
      band === 0
        ? isSaturnFocused
          ? 'rgba(226,232,240,0.88)'
          : 'rgba(254,240,138,0.88)'
        : 'rgba(251,191,36,0.48)';
    ctx.lineWidth = Math.max(2, planetR * (0.13 - band * 0.025));
    ctx.beginPath();
    ctx.ellipse(0, 0, ringOuterX * scale, ringOuterY * scale, 0, 0, Math.PI);
    ctx.stroke();
  }
  ctx.restore();

  // Two Glowing Orbiting Companion Planets (Shukra / Brihaspati / Surya)
  const satellites = [
    { rx: minDim * 0.34, speed: 0.65, phase: 0.4, r: planetR * 0.28, color: '#FEF08A', glow: '#F59E0B' },
    { rx: minDim * 0.44, speed: -0.44, phase: 2.8, r: planetR * 0.22, color: '#FBCFE8', glow: '#F43F5E' },
  ];
  for (const sat of satellites) {
    const ang = globalSec * sat.speed + sat.phase;
    const sx = Math.cos(ang) * sat.rx;
    const sy = Math.sin(ang) * sat.rx * orbitTilt;
    const depthScale = 0.8 + (Math.sin(ang) + 1) * 0.22;
    ctx.save();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.fillStyle = sat.color;
    ctx.beginPath();
    ctx.arc(sx, sy, sat.r * depthScale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Mode D2: 2.5D Multi-Layer Temple / Ritual Parallax Stage
 * Renders slow-drifting background layer, volumetric diagonal God Rays,
 * subtle micro camera drift, and rising golden incense embers.
 */
function drawParallax25dAtmosphere(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  globalSec: number;
  sceneProgress: number;
  bgImage: HTMLImageElement | null;
  palette: VedicTopicPalette;
  voiceEnergy: number;
}): void {
  const { ctx, width, height, globalSec, sceneProgress, bgImage, palette, voiceEnergy } = params;
  const minDim = Math.min(width, height);
  const microX = Math.sin(globalSec * 1.15) * width * 0.008;
  const microY = Math.cos(globalSec * 0.92) * height * 0.006;

  // Layer 1 (Far Background — watermark-safe slow 0.4x parallax drift)
  if (bgImage && bgImage.naturalWidth > 0) {
    ctx.save();
    drawWatermarkSafeCoverImage(
      ctx,
      bgImage,
      width,
      height,
      1.08 + sceneProgress * 0.06,
      microX * 0.55,
      microY * 0.55,
    );
    const scrim = ctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, 'rgba(10, 7, 16, 0.48)');
    scrim.addColorStop(0.45, 'rgba(14, 9, 18, 0.26)');
    scrim.addColorStop(1, 'rgba(8, 5, 14, 0.78)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else {
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, palette.bgTop);
    bg.addColorStop(0.5, palette.bgMid);
    bg.addColorStop(1, palette.bgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
  }

  // Layer 2: Volumetric Diagonal God Rays (breathing softly with voiceEnergy)
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const rayAlpha = 0.11 + voiceEnergy * 0.09;
  for (let r = 0; r < 5; r++) {
    const sway = Math.sin(globalSec * 0.45 + r * 1.1) * width * 0.035;
    const originX = width * (0.18 + r * 0.16) + sway;
    const beamW = width * (0.14 + (r % 2) * 0.06);
    const rayGrad = ctx.createLinearGradient(originX, 0, originX + width * 0.18, height * 0.82);
    rayGrad.addColorStop(0, `rgba(254, 240, 138, ${rayAlpha.toFixed(3)})`);
    rayGrad.addColorStop(0.55, `rgba(245, 158, 11, ${(rayAlpha * 0.45).toFixed(3)})`);
    rayGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = rayGrad;
    ctx.beginPath();
    ctx.moveTo(originX - beamW * 0.3, 0);
    ctx.lineTo(originX + beamW * 0.35, 0);
    ctx.lineTo(originX + beamW * 1.15, height * 0.88);
    ctx.lineTo(originX - beamW * 0.08, height * 0.88);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Layer 3 (Foreground Parallax — faster rising golden embers / temple sparks)
  ctx.save();
  const emberCount = 28;
  for (let i = 0; i < emberCount; i++) {
    const seed = Math.sin(i * 91.7 + 14.3) * 43758.5453;
    const frac = seed - Math.floor(seed);
    const speed = 0.08 + (i % 5) * 0.025;
    const pyNorm = 1.05 - ((frac + globalSec * speed) % 1.15);
    const px =
      ((i * 137.5) % width) +
      Math.sin(globalSec * 1.3 + i) * 24 +
      microX * 2.2;
    const py = pyNorm * height + microY * 1.8;
    const r = 1.6 + (i % 4) * 1.05;
    const alpha = Math.max(0, Math.min(0.85, Math.sin(clamp01(pyNorm) * Math.PI) * 0.78));
    ctx.fillStyle = i % 3 === 0 ? `rgba(254, 243, 199, ${alpha.toFixed(2)})` : `rgba(251, 191, 36, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Mode B: Full-Screen AI Cinematic Scene with Hook 1.15x Opener Pulse, Ken Burns pan/zoom, & Golden Dust
 */
function drawAiCinematicBackdrop(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  globalSec: number;
  localSec: number;
  sceneProgress: number;
  isHookShot: boolean;
  bgImage: HTMLImageElement;
  palette: VedicTopicPalette;
  voiceEnergy: number;
}): void {
  const { ctx, width, height, globalSec, localSec, sceneProgress, isHookShot, bgImage, palette, voiceEnergy } = params;
  ctx.save();
  // Hook Shot 1 opens with crisp 1.15x scale pulse, subsequent shots glide with watermark-safe >=1.07x Ken Burns zoom
  const zoomFactor = isHookShot
    ? 1.16 - easeOutCubic(Math.min(1, localSec / 2.2)) * 0.09 + sceneProgress * 0.04
    : 1.07 + sceneProgress * 0.08;
  const panX = Math.sin(sceneProgress * Math.PI * 0.85) * width * 0.022;
  const panY = (sceneProgress - 0.5) * height * 0.016;
  drawWatermarkSafeCoverImage(ctx, bgImage, width, height, zoomFactor, panX, panY);

  // Subtle editorial vignette + top/bottom legibility gradient
  const scrim = ctx.createLinearGradient(0, 0, 0, height);
  scrim.addColorStop(0, 'rgba(6, 8, 16, 0.50)');
  scrim.addColorStop(0.28, 'rgba(6, 8, 16, 0.12)');
  scrim.addColorStop(0.62, 'rgba(6, 8, 16, 0.24)');
  scrim.addColorStop(1, 'rgba(6, 8, 16, 0.76)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, width, height);

  // Subtle Voice-Reactive Golden Rim Glow
  if (voiceEnergy > 0.04) {
    const rim = ctx.createRadialGradient(width * 0.5, height * 0.44, Math.min(width, height) * 0.25, width * 0.5, height * 0.44, Math.max(width, height) * 0.72);
    rim.addColorStop(0, 'transparent');
    rim.addColorStop(1, `rgba(251, 191, 36, ${(voiceEnergy * 0.18).toFixed(3)})`);
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, width, height);
  }

  // Floating Golden Dust Particles
  for (let i = 0; i < 24; i++) {
    const seed = Math.sin(i * 63.1 + 7.9) * 43758.5453;
    const f = seed - Math.floor(seed);
    const yNorm = 1.02 - ((f + globalSec * (0.05 + (i % 4) * 0.015)) % 1.08);
    const x = ((i * 149.3) % width) + Math.sin(globalSec * 0.9 + i) * 18;
    const y = yNorm * height;
    const alpha = Math.max(0, Math.sin(clamp01(yNorm) * Math.PI) * 0.65);
    ctx.fillStyle = i % 2 === 0 ? palette.secondary : `rgba(253, 230, 138, ${alpha.toFixed(2)})`;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, 1.5 + (i % 3) * 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Full-Frame Royal Vedic Cosmic Zodiac Emblem Fallback for Shot 1 (Hook Shot).
 * Guarantees Shot 1 NEVER renders an empty translucent box even if an AI backdrop isn't loaded yet.
 */
function drawRoyalVedicCosmicEmblem(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  globalSec: number;
  localSec: number;
  palette: VedicTopicPalette;
  voiceEnergy: number;
}): void {
  const { ctx, width, height, globalSec, localSec, palette, voiceEnergy } = params;
  const minDim = Math.min(width, height);
  const cx = width * 0.5;
  const cy = height > width * 1.1 ? height * 0.42 : height * 0.46;
  const openerScale = 1.12 - easeOutCubic(Math.min(1, localSec / 1.8)) * 0.1;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(openerScale, openerScale);

  // Full-frame golden cosmic aurora rays
  const auraR = minDim * (0.58 + voiceEnergy * 0.08);
  const aura = ctx.createRadialGradient(0, 0, minDim * 0.04, 0, 0, auraR);
  aura.addColorStop(0, palette.glowRgba);
  aura.addColorStop(0.45, palette.softWashRgba);
  aura.addColorStop(1, 'transparent');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, auraR, 0, Math.PI * 2);
  ctx.fill();

  // Outer rotating 12-Rashi Celestial Zodiac Ring
  const outerR = minDim * 0.36;
  ctx.save();
  ctx.rotate(globalSec * 0.12);
  ctx.strokeStyle = palette.primary;
  ctx.lineWidth = Math.max(2, minDim * 0.004);
  ctx.globalAlpha = 0.78;
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = palette.secondary;
  ctx.lineWidth = Math.max(1.2, minDim * 0.0022);
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.arc(0, 0, outerR * 0.84, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * outerR * 0.84, Math.sin(a) * outerR * 0.84);
    ctx.lineTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
    ctx.stroke();
    ctx.fillStyle = i % 2 === 0 ? '#FEF08A' : palette.primary;
    ctx.beginPath();
    ctx.arc(
      Math.cos(a + Math.PI / 12) * outerR * 0.92,
      Math.sin(a + Math.PI / 12) * outerR * 0.92,
      Math.max(2.5, minDim * 0.0045),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();

  // Counter-rotating 8-Petal Sacred Golden Lotus Geometry
  ctx.save();
  ctx.rotate(-globalSec * 0.18);
  const lotusR = outerR * 0.62;
  for (let p = 0; p < 8; p++) {
    ctx.save();
    ctx.rotate((p / 8) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(0, -lotusR * 0.18);
    ctx.quadraticCurveTo(lotusR * 0.32, -lotusR * 0.55, 0, -lotusR);
    ctx.quadraticCurveTo(-lotusR * 0.32, -lotusR * 0.55, 0, -lotusR * 0.18);
    ctx.closePath();
    ctx.fillStyle = p % 2 === 0 ? 'rgba(245, 196, 81, 0.24)' : 'rgba(251, 146, 60, 0.18)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.68)';
    ctx.lineWidth = Math.max(1.5, minDim * 0.0024);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Radiant Surya / Jyotish Core
  const coreR = outerR * (0.24 + voiceEnergy * 0.04);
  const core = ctx.createRadialGradient(0, 0, 2, 0, 0, coreR);
  core.addColorStop(0, '#FFFBEB');
  core.addColorStop(0.45, '#F5C451');
  core.addColorStop(1, 'rgba(217, 119, 6, 0.08)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, coreR, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Clean, Calm Starfield & Gradient Backdrop for Single-Hero Foreground Shots
 * (Kundli, Kalash, Opening Doors, Mantra Mala, Diya Flame, Closing Lotus Emblem).
 * Strictly NEVER draws 3D Saturn, orbital rings, orbiting planets, or inner square frames
 * so foreground hero graphics stay razor-clean with zero background bleed-through.
 */
function drawCalmCosmicStarfieldBackdrop(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  globalSec: number;
  palette: VedicTopicPalette;
  voiceEnergy: number;
  withSoftEmbers?: boolean;
}): void {
  const { ctx, width, height, globalSec, palette, voiceEnergy, withSoftEmbers = false } = params;
  const minDim = Math.min(width, height);
  const cx = width * 0.5;
  const cy = height * 0.42;

  ctx.save();
  // Deep calm vertical + radial cosmic gradient matched to topic palette
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, palette.bgTop);
  bg.addColorStop(0.5, palette.bgMid);
  bg.addColorStop(1, '#040610');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Edge-less calm ambient nebula glow behind center hero
  const washR = minDim * (0.62 + voiceEnergy * 0.08);
  const wash = ctx.createRadialGradient(cx, cy, minDim * 0.05, cx, cy, washR);
  wash.addColorStop(0, palette.softWashRgba);
  wash.addColorStop(0.6, 'rgba(15, 23, 42, 0.08)');
  wash.addColorStop(1, 'transparent');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, width, height);

  // Calm gentle twinkling starfield (pure pinpoint stars, zero planets or rings)
  const starCount = 72;
  for (let i = 0; i < starCount; i++) {
    const seedX = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    const seedY = Math.sin(i * 269.5 + 183.3) * 43758.5453;
    const sx = (seedX - Math.floor(seedX)) * width;
    const sy = (seedY - Math.floor(seedY)) * height;
    const twinkle = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(globalSec * (1.1 + (i % 5) * 0.35) + i * 1.7));
    const starR = i % 7 === 0 ? 1.8 : 1.1;
    ctx.fillStyle =
      i % 6 === 0
        ? `rgba(254, 240, 138, ${(twinkle * 0.72).toFixed(2)})`
        : `rgba(241, 245, 249, ${(twinkle * 0.65).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, starR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Optional subtle upward-drifting golden dust motes for temple/remedy mood (no arch or box)
  if (withSoftEmbers) {
    for (let i = 0; i < 18; i++) {
      const seed = Math.sin(i * 91.7 + 14.3) * 43758.5453;
      const frac = seed - Math.floor(seed);
      const pyNorm = 1.04 - ((frac + globalSec * (0.055 + (i % 4) * 0.015)) % 1.1);
      const px = ((i * 149.3) % width) + Math.sin(globalSec * 0.9 + i) * 18;
      const py = pyNorm * height;
      const alpha = Math.max(0, Math.min(0.65, Math.sin(clamp01(pyNorm) * Math.PI) * 0.58));
      ctx.fillStyle = `rgba(253, 230, 138, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(px, py, 1.4 + (i % 3) * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawSingleSceneLayer(opts: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  scene: CompiledTimelineScene;
  totalScenesCount?: number;
  localSec: number;
  globalTimeSec: number;
  theme: BrowserMotionThemeId;
  visualStyleMode?: CinemaVisualStyleMode;
  enable3dCharacter?: boolean;
  bgImage: HTMLImageElement | null;
  bgVideo?: HTMLVideoElement | null;
  visualPreset?: VisualPresetId;
  isVedicBrand?: boolean;
  brandWebsiteCta?: string;
  brandName?: string;
  brandLanguage?: string;
  brandLogoImage?: HTMLImageElement | null;
  brandLogoUrl?: string;
  audioPulse?: number;
  voiceEnvelope?: Float32Array | null;
  bgmEnvelope?: Float32Array | null;
  hasVoiceAudio?: boolean;
  lipSyncTrack?: LipSyncVisemeTrack | null;
  hasTicker?: boolean;
  styleVariant?: VideoStyleVariant;
  activeVisualSkill?: CustomVisualSkillProfile | null;
  customGraphics?: CustomUploadedGraphic[];
  customOverlayImages?: Map<string, HTMLImageElement>;
  activeHookBannerTitle?: string;
  rich2dSceneEngineEnabled?: boolean;
  characterOpacity?: number;
  foregroundOpacity?: number;
  hudOverlayOpacity?: number;
  captionOpacity?: number;
  skipCaptions?: boolean;
  hideCaptionsOverride?: boolean;
  userCaptionPrefs?: UserCaptionPillPrefs;
  prevBlueprintShot?: import('./mp4DirectorService').BlueprintShotSpec | null;
  renderMode?: BlueprintRenderMode;
  glowIntensityOverride?: number;
  captionClearanceText?: string;
  hasVisibleFooterHandle?: boolean;
  reservedBottomFooterTopY?: number;
  isFinalExport?: boolean;
  exportFullRes3d?: boolean;
  assetLibraryMedia?: Record<string, unknown> | null;
  allowDebugPills?: boolean;
}): ThemeVisualStyle {
  const {
    ctx,
    width,
    height,
    scene,
    totalScenesCount = 6,
    localSec,
    globalTimeSec,
    theme,
    visualStyleMode = 'auto_cinema_mix',
    enable3dCharacter,
    bgImage,
    bgVideo = null,
    visualPreset,
    isVedicBrand = false,
    brandWebsiteCta = '',
    brandName = '',
    brandLanguage = '',
    brandLogoImage = null,
    brandLogoUrl = '',
    audioPulse = 0,
    voiceEnvelope = null,
    bgmEnvelope = null,
    hasVoiceAudio = false,
    lipSyncTrack = null,
    hasTicker = false,
    styleVariant,
    activeVisualSkill = null,
    customGraphics,
    customOverlayImages,
    activeHookBannerTitle = '',
    rich2dSceneEngineEnabled = true,
    characterOpacity = 1,
    foregroundOpacity = 1,
    hudOverlayOpacity,
    captionOpacity = 1,
    skipCaptions = false,
    hideCaptionsOverride = false,
    userCaptionPrefs,
    prevBlueprintShot = null,
    renderMode,
    glowIntensityOverride,
    captionClearanceText,
    hasVisibleFooterHandle,
    reservedBottomFooterTopY,
    isFinalExport = false,
    exportFullRes3d = false,
    assetLibraryMedia = null,
    allowDebugPills = false,
  } = opts;
  const isSquare = Math.abs(width - height) < 40;
  const isPortrait = height > width * 1.1;
  const minDim = Math.min(width, height);
  const sceneProgress = clamp01(localSec / Math.max(0.1, scene.durationSec));
  const hasBgVideo = Boolean(bgVideo && bgVideo.videoWidth > 0 && bgVideo.readyState >= 2);
  const shotTextForMix = `${scene.cleanKicker} ${scene.cleanCaption} ${scene.cleanNarration}`;
  const resolvedVisualMode = resolveShotVisualMode(
    scene.scene,
    scene.index,
    totalScenesCount,
    visualStyleMode,
    enable3dCharacter,
  );
  const topicPalette = detectVedicTopicPalette(shotTextForMix);
  // Honor user-uploaded custom backdrop or decoded per-shot image while keeping 2D/2.5D procedural visuals as default
  const effectiveBgImage: HTMLImageElement | null =
    bgImage && bgImage.complete && bgImage.naturalWidth > 0 ? bgImage : null;
  const hasAiImage = hasBgVideo || Boolean(effectiveBgImage);
  const isHookShot = scene.index === 0;
  const customAnim = scene.scene.customAnim;
  const baseStyle = applyCustomStyleOverrides(
    getThemeStyle(theme, scene.context, hasAiImage, styleVariant),
    activeVisualSkill,
    customAnim,
  );
  const isVedicContext =
    isVedicBrand ||
    scene.context === 'vedic_kundali' ||
    scene.context === 'vedic_vivah' ||
    scene.context === 'vedic_upay' ||
    scene.context === 'vedic_wealth' ||
    scene.context === 'vedic_graha' ||
    scene.context === 'vedic_yantra' ||
    scene.context === 'vedic_mala' ||
    scene.context === 'vedic_brihaspati';

  // Apply topic-matched Vedic color accents unless the user/template set an explicit customAnim.accent or activeVisualSkill
  const hasExplicitCustomAccent = Boolean(customAnim?.accent && customAnim.accent.trim());
  const style: ThemeVisualStyle =
    isVedicContext && !activeVisualSkill && !hasExplicitCustomAccent
      ? {
          ...baseStyle,
          accent: topicPalette.primary,
          pillBorder: topicPalette.ringStroke,
        }
      : baseStyle;

  const framingMeta = styleVariant ? getFramingVariantMeta(styleVariant.framingVariant) : null;
  const artScaleMul = framingMeta?.artScaleMultiplier ?? 1;
  const headlineShift = framingMeta?.headlineShiftRatio ?? 0;
  const effZoomIntensity = customAnim?.zoomIntensity ?? activeVisualSkill?.zoomIntensity ?? 1;
  const effMotionSpeed = customAnim?.motionSpeed ?? activeVisualSkill?.motionSpeed ?? 1;
  const effParticles = customAnim?.particles ?? activeVisualSkill?.particles;

  // Evaluate Pluggable 60fps Animation Drivers (Audio-Amplitude Mouth/Pulse Sync + Auto-Blink + future plugins)
  const activeWordToken = scene.words.find(
    (w) => sceneProgress >= w.startNorm && sceneProgress <= w.endNorm,
  );
  const driverState = evaluateAnimationDrivers({
    globalSec: globalTimeSec,
    localSec,
    sceneProgress,
    audioEnergy: audioPulse,
    hasVoiceAudio,
    sceneIndex: scene.index,
    sceneText: shotTextForMix,
    activeWord: activeWordToken?.text,
    motionTheme: theme,
    width,
    height,
  });
  const activeWordPos = activeWordToken
    ? clamp01(
        (sceneProgress - activeWordToken.startNorm) /
          Math.max(0.015, activeWordToken.endNorm - activeWordToken.startNorm),
      )
    : 0;
  const phoneticHint = activeWordToken
    ? inferPhoneticVisemeForWord(activeWordToken.text, activeWordPos)
    : null;

  // Strict 1:1 shot-locked voiced window & inter-turn pause gate: prevents audio/lip-sync bleed across shot cuts,
  // lead-in silence, holdEndSec tails, inter-shot pauses, and inter-turn pauseAfterSec gaps!
  const isOutsideShotVoicedWindow =
    (typeof scene.voicedStartNorm === 'number' && sceneProgress < scene.voicedStartNorm - 0.002) ||
    (typeof scene.voicedEndNorm === 'number' && sceneProgress > scene.voicedEndNorm + 0.002);
  const turnWindows = scene.dialogueTurnWindows;
  const isInsideTurnPauseGap =
    Array.isArray(turnWindows) &&
    turnWindows.length > 0 &&
    !turnWindows.some(
      (tw) => sceneProgress >= tw.voicedStartNorm - 0.002 && sceneProgress <= tw.voicedEndNorm + 0.002,
    );

  if (isOutsideShotVoicedWindow || isInsideTurnPauseGap) {
    driverState.mouthOpenness = 0;
    driverState.viseme = 'rest';
    driverState.energyPulse = Math.min(driverState.energyPulse, 0.02);
  } else if (lipSyncTrack && lipSyncTrack.jawOpen.length > 0) {
    const bpViseme: LipSyncVisemeSample = {
      jawOpen: 0,
      lipRound: 0,
      lipWide: 0,
      lipClose: 0,
      energy: 0,
    };
    sampleLipSyncVisemeAtTime(lipSyncTrack, globalTimeSec, bpViseme);
    if (bpViseme.jawOpen < 0.06) {
      // Genuine silence, breath pause, lead-in, or holdEndSec tail: keep lips strictly closed
      driverState.mouthOpenness = 0;
      driverState.viseme = 'rest';
      driverState.energyPulse = Math.min(driverState.energyPulse, 0.03);
    } else {
      driverState.mouthOpenness = clamp01(bpViseme.jawOpen);
      driverState.energyPulse = Math.max(driverState.energyPulse, bpViseme.energy);
      // Strong acoustic formant cues win; neutral mid-band speech blends with active word phonetic viseme
      if (bpViseme.lipClose > 0.62) {
        driverState.viseme = 'mbp';
        driverState.mouthOpenness = Math.min(driverState.mouthOpenness, 0.08);
      } else if (bpViseme.lipRound > 0.44) {
        driverState.viseme = 'oo';
      } else if (bpViseme.lipWide > 0.41) {
        driverState.viseme = 'ee';
      } else if (phoneticHint && phoneticHint.viseme !== 'rest') {
        driverState.viseme = phoneticHint.viseme;
        if (phoneticHint.viseme === 'mbp') {
          driverState.mouthOpenness = Math.min(driverState.mouthOpenness, 0.12);
        }
      } else if (bpViseme.jawOpen > 0.42) {
        driverState.viseme = 'aa';
      } else {
        driverState.viseme = 'fv';
      }
    }
  } else if (scene.words.length > 0) {
    // Word-boundary + Devanagari/Latin phonetic syllable envelope (closes cleanly during lead-in, pauses & holdEndSec)
    if (activeWordToken && phoneticHint) {
      driverState.mouthOpenness = clamp01(phoneticHint.openness);
      driverState.viseme = phoneticHint.viseme;
    } else {
      driverState.mouthOpenness = 0;
      driverState.viseme = 'rest';
    }
  }
  const effectivePulse = Math.max(audioPulse, driverState.energyPulse);

  // Resolve active custom SVG overlay OR uploaded custom graphic matched by ID / Hindi-English triggerKeywords
  let resolvedCustomOverlay: {
    image: HTMLImageElement;
    motionPreset: CustomMotionPreset;
    scale?: number;
    opacity?: number;
    motionSpeed?: number;
  } | null = null;

  if (customOverlayImages && customOverlayImages.size > 0) {
    if (customAnim?.svgOverlayDataUrl) {
      const svgImg = customOverlayImages.get(customAnim.svgOverlayDataUrl);
      if (svgImg && svgImg.naturalWidth > 0) {
        resolvedCustomOverlay = {
          image: svgImg,
          motionPreset:
            customAnim.svgMotionPreset || activeVisualSkill?.preferredMotionPreset || 'float',
          scale: 1.08,
          opacity: 1,
          motionSpeed: effMotionSpeed,
        };
      }
    }
    if (!resolvedCustomOverlay) {
      const matchedGraphic = matchCustomGraphicForShotText(
        shotTextForMix,
        customGraphics,
        customAnim?.customGraphicId,
      );
      if (matchedGraphic) {
        const gImg =
          customOverlayImages.get(matchedGraphic.id) ||
          customOverlayImages.get(matchedGraphic.dataUrl);
        if (gImg && gImg.naturalWidth > 0) {
          resolvedCustomOverlay = {
            image: gImg,
            motionPreset:
              customAnim?.svgMotionPreset ||
              matchedGraphic.motionPreset ||
              activeVisualSkill?.preferredMotionPreset ||
              'float',
            scale: matchedGraphic.scale || 1,
            opacity: matchedGraphic.opacity || 1,
            motionSpeed: effMotionSpeed,
          };
        }
      }
    }
  }

  // ---------- STRICT SINGLE-HERO VISUAL ENGINE DISPATCHER ----------
  // Resolve the ONE exclusive primary visual engine for this shot BEFORE drawing any background stage.
  // Guarantees Mode D (3D Saturn / Orbiting Planets) NEVER draws behind Animated Kundli,
  // Script-Driven Actions (Kalash, Doors, Mala, Diya, Kundli), or Center Vector Emblems.
  const isFirstFourSecHook = isHookShot || globalTimeSec < 4.0;
  const is3dHumanActiveOnShot =
    resolvedVisualMode === 'digital_human_3d' && Boolean(enable3dCharacter);
  const allowBoxedLayoutsOnShot =
    !isFirstFourSecHook &&
    !is3dHumanActiveOnShot &&
    resolvedVisualMode !== 'cinema_3d_space';
  const effectiveCustomOverlay = isFirstFourSecHook ? null : resolvedCustomOverlay;
  const layoutMode: SceneLayoutMode = allowBoxedLayoutsOnShot
    ? customAnim?.layoutMode ||
      scene.scene.layoutMode ||
      activeVisualSkill?.defaultLayoutMode ||
      'standard_emblem'
    : 'standard_emblem';

  // Safe middle visual zone (strictly 25%..72% height so top brand pills & bottom 1-line captions NEVER overlap)
  const isTallPortrait = height > width * 1.4;
  const artCenterY = isSquare
    ? height * 0.44
    : isPortrait
      ? isTallPortrait
        ? height * 0.445
        : height * 0.44
      : height * 0.45;
  const baseArtSize = isSquare
    ? minDim * 0.34
    : isPortrait
      ? isTallPortrait
        ? width * 0.43
        : width * 0.38
      : height * 0.35;
  const artSize = Math.round(baseArtSize * artScaleMul);

  const activeSelfCodedAnim = customAnim?.selfCodedAnimationId
    ? getSelfCodedAnimationById(customAnim.selfCodedAnimationId)
    : null;

  const hasExplicit2dRig = Boolean(customAnim?.characterRig);
  const shouldRenderArticulated2dRig =
    allowBoxedLayoutsOnShot &&
    !hasBgVideo &&
    !effectiveCustomOverlay &&
    !activeSelfCodedAnim &&
    layoutMode === 'standard_emblem' &&
    scene.context !== 'cta' &&
    hasExplicit2dRig;

  const directorSpec =
    scene.scene.directorSpec || compileShotDirectorSpec(scene.scene, scene.index);

  const resolveActiveKundliHouses = (allowDefaultFallback = true): number[] => {
    const presetHouses = scene.scene.houses || [];
    if (presetHouses.length > 0) return presetHouses;
    const hText = `${scene.cleanKicker} ${scene.cleanCaption} ${scene.cleanNarration}`.toLowerCase();
    const detected: number[] = [];
    const housePatterns: Array<[number, RegExp]> = [
      [1, /(प्रथम|पहला|लग्न भाव|1st\s*house|\bhouse\s*1\b)/i],
      [2, /(द्वितीय|दूसरा|दूसरे|धन भाव|2nd\s*house|\bhouse\s*2\b|\b2\s*भाव)/i],
      [3, /(तृतीय|तीसरा|3rd\s*house|\bhouse\s*3\b)/i],
      [4, /(चतुर्थ|चौथा|सुख भाव|4th\s*house|\bhouse\s*4\b)/i],
      [5, /(पंचम|पांचवा|पाँचवाँ|5th\s*house|\bhouse\s*5\b)/i],
      [6, /(षष्ठ|छठा|6th\s*house|\bhouse\s*6\b)/i],
      [7, /(सप्तम|सातवां|सातवाँ|विवाह भाव|7th\s*house|\bhouse\s*7\b)/i],
      [8, /(अष्टम|आठवां|आठवाँ|8th\s*house|\bhouse\s*8\b)/i],
      [9, /(नवम|नौवां|नौवाँ|भाग्य भाव|9th\s*house|\bhouse\s*9\b)/i],
      [10, /(दशम|दसवां|दसवाँ|कर्म भाव|10th\s*house|\bhouse\s*10\b)/i],
      [11, /(ग्यारहवाँ|ग्यारहवां|ग्यारहवे|एकादश|लाभ भाव|11th\s*house|\bhouse\s*11\b|\b11\s*भाव)/i],
      [12, /(द्वादश|बारहवां|बारहवाँ|व्यय भाव|12th\s*house|\bhouse\s*12\b)/i],
    ];
    for (const [hNum, rx] of housePatterns) {
      if (rx.test(hText)) detected.push(hNum);
    }
    return detected.length > 0 ? detected : allowDefaultFallback ? [2, 11] : [];
  };

  const canRunDirectorAction =
    !effectiveCustomOverlay &&
    !activeSelfCodedAnim &&
    !is3dHumanActiveOnShot &&
    resolvedVisualMode !== 'vedic_vector' &&
    scene.context !== 'cta' &&
    directorSpec.action !== 'ai_slow_motion';

  const isDedicatedPlanetaryShot =
    resolvedVisualMode === 'cinema_3d_space' &&
    !canRunDirectorAction &&
    !effectiveCustomOverlay &&
    !activeSelfCodedAnim &&
    scene.context !== 'cta' &&
    scene.context !== 'vedic_kundali' &&
    scene.context !== 'vedic_upay' &&
    scene.context !== 'vedic_vivah' &&
    scene.context !== 'vedic_wealth' &&
    scene.context !== 'vedic_mala' &&
    scene.context !== 'vedic_yantra' &&
    scene.context !== 'vedic_brihaspati' &&
    (scene.context === 'vedic_graha' ||
      /गोचर|शनि|बृहस्पति|राहु|केतु|सूर्य|मंगल|शुक्र|नक्षत्र|ग्रह|transit|saturn|jupiter|rahu|ketu|venus|mars|planet|orbit|graha/i.test(
        shotTextForMix,
      ));

  const hasCustomCinemaShotCode =
    rich2dSceneEngineEnabled && Boolean(customAnim?.customShotCode?.trim());

  // Any explicit uploaded or assigned `customAnim.blueprintShot` ALWAYS renders via `blueprint_2d`,
  // even if `rich2dSceneEngineEnabled` was previously toggled false in localStorage.
  const blueprintShot = customAnim?.blueprintShot;
  const hasBlueprint2dScene = Boolean(
    blueprintShot && Object.keys(blueprintShot).length > 0,
  );

  type SingleHeroEngine =
    | 'bg_video'
    | 'digital_human_3d'
    | 'blueprint_2d'
    | 'layout_card'
    | 'rig_2d'
    | 'custom_overlay'
    | 'self_coded_3d'
    | 'custom_cinema_shot'
    | 'director_action'
    | 'cinema_3d_space'
    | 'hook_emblem'
    | 'center_vector';

  let shotHeroEngine: SingleHeroEngine;
  if (hasBgVideo) {
    shotHeroEngine = 'bg_video';
  } else if (is3dHumanActiveOnShot) {
    shotHeroEngine = 'digital_human_3d';
  } else if (hasBlueprint2dScene) {
    shotHeroEngine = 'blueprint_2d';
  } else if (
    allowBoxedLayoutsOnShot &&
    (layoutMode === 'split_compare' || layoutMode === 'bullet_list_123') &&
    !effectiveCustomOverlay &&
    !activeSelfCodedAnim &&
    !hasCustomCinemaShotCode
  ) {
    shotHeroEngine = 'layout_card';
  } else if (shouldRenderArticulated2dRig && !hasCustomCinemaShotCode) {
    shotHeroEngine = 'rig_2d';
  } else if (effectiveCustomOverlay) {
    shotHeroEngine = 'custom_overlay';
  } else if (activeSelfCodedAnim) {
    shotHeroEngine = 'self_coded_3d';
  } else if (hasCustomCinemaShotCode) {
    shotHeroEngine = 'custom_cinema_shot';
  } else if (canRunDirectorAction) {
    shotHeroEngine = 'director_action';
  } else if (isDedicatedPlanetaryShot) {
    shotHeroEngine = 'cinema_3d_space';
  } else if (isFirstFourSecHook) {
    shotHeroEngine = 'hook_emblem';
  } else {
    shotHeroEngine = 'center_vector';
  }

  // 1. Background Stage (strictly matched to the single active hero engine — zero overlapping planets!)
  if (shotHeroEngine === 'blueprint_2d' && blueprintShot) {
    drawBlueprint2dScene({
      ctx,
      width,
      height,
      shot: shouldSuppressCaptionsForShot(scene, undefined, hideCaptionsOverride)
        ? { ...blueprintShot, hideCaption: true }
        : blueprintShot,
      driverState,
      globalSec: globalTimeSec,
      localSec,
      sceneProgress,
      primaryBg: customAnim?.bgTop || style.bgTop,
      secondaryBg: customAnim?.bgBottom || style.bgBottom,
      accentColor: customAnim?.accent || style.accent,
      metallicAccent: customAnim?.glowColor || style.accentSecondary || '#FDE68A',
      activeHouses:
        blueprintShot.houses && blueprintShot.houses.length > 0
          ? blueprintShot.houses
          : resolveActiveKundliHouses(false),
      glowIntensity: resolveEffectiveGlowIntensityParity({
        shotLightingGlowIntensity: blueprintShot.lighting?.glowIntensity,
        overrideGlowIntensity: glowIntensityOverride,
        cinemaStyleGlowIntensity: customAnim?.cinemaStyleId
          ? getCinemaStyleById(customAnim.cinemaStyleId)?.glowIntensity
          : undefined,
      }),
      volumetricLayers:
        blueprintShot.lighting?.volumetricLayers ??
        (() => {
          const cs = customAnim?.cinemaStyleId ? getCinemaStyleById(customAnim.cinemaStyleId) : undefined;
          return cs?.volumetricLayers ?? (cs?.atmosphere === 'volumetric_rays' ? 3 : undefined);
        })(),
      characterOpacity,
      foregroundOpacity,
      hudOverlayOpacity,
      prevShot: prevBlueprintShot,
      shotSpeaker: blueprintShot.speaker || scene.scene.speaker,
      brandLogoImage,
      brandLogoUrl,
      brandName,
      brandLanguage,
      visualPreset,
      isClosingShot: scene.index === totalScenesCount - 1,
      dialogueTurnWindows: scene.dialogueTurnWindows,
      voicedStartNorm: scene.voicedStartNorm,
      voicedEndNorm: scene.voicedEndNorm,
      renderMode: resolveEffectiveRenderModeParity({
        explicitRenderMode: renderMode,
        shotRenderMode: blueprintShot.renderMode,
        savedRenderMode: loadSavedVolumetricRenderMode(),
      }),
      captionClearanceText: shouldSuppressCaptionsForShot(scene, undefined, hideCaptionsOverride)
        ? ''
        : (captionClearanceText ?? (scene.cleanCaption || scene.scene.caption || scene.scene.narration || '')),
      hasVisibleFooterHandle,
      reservedBottomFooterTopY,
      voiceEnvelope,
      bgmEnvelope,
      isFinalExport,
      exportFullRes3d,
      assetLibraryMedia,
      allowDebugPills,
    });
  } else if (shotHeroEngine === 'digital_human_3d') {
    const avatarSettings = inferAvatarRigSettingsForShot({
      shotIndex: scene.index,
      totalShots: totalScenesCount,
      text: shotTextForMix,
      hasAiBackdrop: false,
      override: scene.scene.avatarRig,
    });
    const darkBase = ctx.createLinearGradient(0, 0, 0, height);
    darkBase.addColorStop(0, topicPalette.bgTop);
    darkBase.addColorStop(1, '#060812');
    ctx.fillStyle = darkBase;
    ctx.fillRect(0, 0, width, height);

    const visemeSample: LipSyncVisemeSample = {
      jawOpen: 0,
      lipRound: 0,
      lipWide: 0,
      lipClose: 0,
      energy: 0,
    };
    if (lipSyncTrack && lipSyncTrack.jawOpen.length > 0) {
      sampleLipSyncVisemeAtTime(lipSyncTrack, globalTimeSec, visemeSample);
    } else {
      synthesizePreviewViseme(globalTimeSec, hasVoiceAudio, effectivePulse, visemeSample);
    }

    const has3dCamKeyframes = Boolean(
      blueprintShot?.cameraKeyframes && blueprintShot.cameraKeyframes.length > 0,
    );
    if (has3dCamKeyframes && blueprintShot) {
      const cam3d = computeCinematicCameraFrame({
        shot: blueprintShot,
        width,
        height,
        sceneProgress,
        pulse: effectivePulse,
        globalSec: globalTimeSec,
      });
      ctx.save();
      applyCinematicCameraTransform(ctx, cam3d, cam3d.stageScale);
      compositeDigitalHuman3dOntoCanvas({
        ctx,
        width,
        height,
        globalSec: globalTimeSec,
        localSec,
        sceneProgress,
        viseme: visemeSample,
        settings: avatarSettings,
        cast: scene.scene.cast,
      });
      ctx.restore();
    } else {
      compositeDigitalHuman3dOntoCanvas({
        ctx,
        width,
        height,
        globalSec: globalTimeSec,
        localSec,
        sceneProgress,
        viseme: visemeSample,
        settings: avatarSettings,
        cast: scene.scene.cast,
      });
    }
  } else if (shotHeroEngine === 'cinema_3d_space') {
    // Dedicated planetary/transit shot ONLY — Mode D 3D Saturn & Orbiting Planets with ZERO foreground graphics on top
    const has3dSpaceCamKfs = Boolean(
      blueprintShot?.cameraKeyframes && blueprintShot.cameraKeyframes.length > 0,
    );
    if (has3dSpaceCamKfs && blueprintShot) {
      const cam3d = computeCinematicCameraFrame({
        shot: blueprintShot,
        width,
        height,
        sceneProgress,
        pulse: effectivePulse,
        globalSec: globalTimeSec,
      });
      ctx.save();
      applyCinematicCameraTransform(ctx, cam3d, cam3d.stageScale);
      drawCinema3dCosmicSpaceStage({
        ctx,
        width,
        height,
        globalSec: globalTimeSec,
        localSec,
        sceneProgress,
        isHookShot,
        bgImage: effectiveBgImage,
        palette: topicPalette,
        voiceEnergy: effectivePulse,
        sceneText: shotTextForMix,
      });
      ctx.restore();
    } else {
      drawCinema3dCosmicSpaceStage({
        ctx,
        width,
        height,
        globalSec: globalTimeSec,
        localSec,
        sceneProgress,
        isHookShot,
        bgImage: effectiveBgImage,
        palette: topicPalette,
        voiceEnergy: effectivePulse,
        sceneText: shotTextForMix,
      });
    }
  } else if (shotHeroEngine === 'bg_video' && bgVideo) {
    ctx.save();
    const vW = bgVideo.videoWidth;
    const vH = bgVideo.videoHeight;
    const scale = Math.max(width / vW, height / vH) * (1.02 + sceneProgress * 0.04 * effZoomIntensity);
    const drawW = vW * scale;
    const drawH = vH * scale;
    const drawX = (width - drawW) / 2;
    const drawY = (height - drawH) / 2;
    ctx.drawImage(bgVideo, drawX, drawY, drawW, drawH);

    // Subtle cinematic readability scrim so HarfBuzz Devanagari captions & brand pills always stay razor-sharp
    const scrim = ctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, 'rgba(6, 8, 16, 0.42)');
    scrim.addColorStop(0.45, 'rgba(6, 8, 16, 0.22)');
    scrim.addColorStop(1, 'rgba(6, 8, 16, 0.68)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else if (effectiveBgImage) {
    // User-uploaded custom backdrop or per-shot image with smooth Ken Burns cover-fit & cinematic readability scrim
    ctx.save();
    const imgW = effectiveBgImage.naturalWidth;
    const imgH = effectiveBgImage.naturalHeight;
    const scale =
      Math.max(width / imgW, height / imgH) * (1.03 + sceneProgress * 0.05 * effZoomIntensity);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const drawX = (width - drawW) / 2;
    const drawY = (height - drawH) / 2;
    ctx.drawImage(effectiveBgImage, drawX, drawY, drawW, drawH);

    const scrim = ctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, style.isDark ? 'rgba(6, 8, 16, 0.48)' : 'rgba(12, 14, 22, 0.34)');
    scrim.addColorStop(0.45, style.isDark ? 'rgba(6, 8, 16, 0.32)' : 'rgba(12, 14, 22, 0.22)');
    scrim.addColorStop(1, style.isDark ? 'rgba(6, 8, 16, 0.74)' : 'rgba(12, 14, 22, 0.62)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else if (isVedicContext || style.isDark) {
    // Global Category-Aware Cinema Atmosphere (3-Layer Depth: Radial Studio Backdrop + Category Volumetric Lighting + Parallax Particles)
    if (!isVedicContext) {
      drawCategoryCinemaAtmosphereBackdrop({
        ctx,
        width,
        height,
        timeSec: globalTimeSec,
        visualPreset,
        audioLevel: effectivePulse,
        customBgTop: customAnim?.bgTop,
        customBgBottom: customAnim?.bgBottom,
        customAccent: customAnim?.accent || style.accent,
      });
    } else if (
      resolvedVisualMode === 'parallax_25d' &&
      shotHeroEngine === 'center_vector' &&
      scene.context !== 'vedic_kundali' &&
      scene.context !== 'cta'
    ) {
      drawParallax25dAtmosphere({
        ctx,
        width,
        height,
        globalSec: globalTimeSec,
        sceneProgress,
        bgImage: effectiveBgImage,
        palette: topicPalette,
        voiceEnergy: effectivePulse,
      });
    } else {
      drawCalmCosmicStarfieldBackdrop({
        ctx,
        width,
        height,
        globalSec: globalTimeSec,
        palette: topicPalette,
        voiceEnergy: effectivePulse,
        withSoftEmbers:
          resolvedVisualMode === 'parallax_25d' ||
          scene.context === 'vedic_upay' ||
          scene.context === 'cta',
      });
    }
  } else {
    // Light / editorial non-Vedic theme atmospheric backdrop
    draw25DImageAndAtmosphere(
      ctx,
      theme,
      style,
      width,
      height,
      globalTimeSec,
      sceneProgress,
      scene.scene.camera_move,
      effectiveBgImage,
      Boolean(effectiveBgImage),
      effectivePulse,
      effZoomIntensity,
      effMotionSpeed,
      effParticles,
    );
  }

  // 1B. Anime / Dramatic 2D Outer Speed-Lines & Rim-Light Overlay
  if (theme === 'anime-dramatic') {
    drawAnimeDramaticSpeedLines({
      ctx,
      width,
      height,
      style,
      globalTimeSec,
      localSec,
      impactBoost: driverState.impactBoost,
      hasMediaBackdrop: hasAiImage,
    });
  }

  // Zero Rectangular Boxes: never draw an outer rectangular card/frame border over cosmic starfield or meditating scenes
  void framingMeta;

  // 2. Top Kicker Badge intentionally omitted on canvas so raw "Shot 2" / "Shot 3" / "Shot 8"
  // debug pills never clutter the video frame; keep layout anchor metrics clean for downstream elements.
  const isHookBannerActive = isHookShot && globalTimeSec >= 0 && globalTimeSec <= 3.05;
  const kickerY = isSquare ? height * 0.175 : isPortrait ? height * 0.165 : height * 0.195;
  const kickerFontSize = Math.round(isSquare ? minDim * 0.025 : isPortrait ? width * 0.026 : height * 0.028);
  const kickerBottomY = isHookBannerActive ? kickerY + Math.round(kickerFontSize * 0.95) : kickerY;

  // 3. Single Exclusive Foreground Hero Stage (tracks exact Kundli bounds for zero text collision)
  //    Obeys split-phase `foregroundOpacity` during dissolves/zooms so outgoing & incoming foregrounds NEVER ghost!
  let kundliBounds: { top: number; bottom: number } | null = null;
  const fgAlpha = Math.max(0, Math.min(1, foregroundOpacity));
  const shouldDrawNonBlueprintForeground = fgAlpha > 0.015;
  if (shouldDrawNonBlueprintForeground && shotHeroEngine !== 'blueprint_2d') {
    ctx.save();
    ctx.globalAlpha *= fgAlpha;
  }

  if (shotHeroEngine === 'blueprint_2d') {
    // Full-frame Master Blueprint 2D scene already rendered cleanly in Stage 1 (characters, background, props & card overlays)
  } else if (!shouldDrawNonBlueprintForeground) {
    // Outgoing/incoming foreground cleanly cleared during midpoint of dissolve transition
  } else if (shotHeroEngine === 'layout_card' && layoutMode === 'split_compare') {
    drawSplitCompareLayout({
      ctx,
      scene,
      style,
      width,
      height,
      centerY: artCenterY,
      localSec,
      hasAiImage,
    });
  } else if (shotHeroEngine === 'layout_card' && layoutMode === 'bullet_list_123') {
    drawBulletList123Layout({
      ctx,
      scene,
      style,
      width,
      height,
      centerY: artCenterY,
      localSec,
      hasAiImage,
    });
  } else if (shotHeroEngine === 'rig_2d') {
    const rigConfig = resolveCharacterRigForShot(scene.scene, visualPreset);
    const stageW = Math.max(Math.round(artSize * 1.65), Math.round(width * 0.94));
    const stageH = Math.round(artSize * 1.02);
    drawArticulatedCharacter2DStage(ctx, {
      x: Math.round(width / 2 - stageW / 2),
      y: Math.round(artCenterY - stageH / 2),
      cardW: stageW,
      cardH: stageH,
      config: rigConfig,
      driverState,
      globalSec: globalTimeSec,
      localSec,
      kickerText: scene.cleanKicker,
      captionText: scene.cleanCaption,
      isDark: style.isDark,
      visualPreset,
    });
  } else if (shotHeroEngine === 'self_coded_3d' && activeSelfCodedAnim) {
    // Crash-proof sandboxed execution of AI Self-Coded 60fps Canvas/3D procedural code
    const categoryPalette = getCategorySelfCodedPalette(
      activeSelfCodedAnim.category || visualPreset,
      isVedicContext
        ? {
            primary: topicPalette.primary,
            secondary: style.accentSecondary,
            accent: style.accent,
            glow: topicPalette.glowRgba,
            bgTop: topicPalette.bgTop,
            bgBottom: style.bgBottom,
            isDark: style.isDark,
          }
        : {
            accent: customAnim?.accent || style.accent,
            isDark: style.isDark,
          },
    );
    const renderedOk = renderSelfCodedAnimationSafe({
      preset: activeSelfCodedAnim,
      ctx,
      width,
      height,
      progress: sceneProgress,
      time: globalTimeSec,
      audioLevel: effectivePulse,
      palette: categoryPalette,
    });
    if (!renderedOk) {
      // Graceful fallback to glowing cosmic Mandala emblem if AI code throws at runtime
      drawRoyalVedicCosmicEmblem({
        ctx,
        width,
        height,
        globalSec: globalTimeSec,
        localSec,
        palette: topicPalette,
        voiceEnergy: effectivePulse,
      });
    }
  } else if (shotHeroEngine === 'custom_cinema_shot' && customAnim?.customShotCode) {
    // Full 4-layer cinema-grade custom 60fps Canvas shot (AI-generated or keyword preset) executed safely inside try/catch sandbox
    const renderedOk = executeCustomShotCodeSafe({
      code: customAnim.customShotCode,
      ctx,
      progress: sceneProgress,
      width,
      height,
      time: globalTimeSec,
      audioLevel: effectivePulse,
      palette: {
        primary: customAnim.accent || style.accent,
        secondary: customAnim.glowColor || style.accentSecondary,
        accent: customAnim.accent || style.accent,
        glow: topicPalette.glowRgba,
        bgTop: customAnim.bgTop || style.bgTop,
        bgBottom: customAnim.bgBottom || style.bgBottom,
        isDark: style.isDark,
      },
    });
    // When a user explicitly uploaded a custom backdrop image, softly blend it with screen/cover readability over opaque shot backdrops
    if (renderedOk && effectiveBgImage) {
      ctx.save();
      const imgW = effectiveBgImage.naturalWidth;
      const imgH = effectiveBgImage.naturalHeight;
      const scale =
        Math.max(width / imgW, height / imgH) * (1.03 + sceneProgress * 0.05 * effZoomIntensity);
      const drawW = imgW * scale;
      const drawH = imgH * scale;
      ctx.globalAlpha = 0.28;
      ctx.drawImage(effectiveBgImage, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
      ctx.restore();
    }
    if (!renderedOk) {
      // Shot-index-diverse vector fallback (never repeats the same static lotus across every shot)
      const fallbackContexts: SceneContextKind[] = [
        'vedic_graha',
        'vedic_upay',
        'vedic_wealth',
        'vedic_yantra',
        'vedic_kundali',
        'vedic_mala',
      ];
      drawContextVectorArt(
        ctx,
        fallbackContexts[scene.index % fallbackContexts.length],
        scene.scene.houses || [],
        theme,
        style,
        width / 2,
        artCenterY,
        artSize,
        localSec,
        globalTimeSec,
        hasAiImage,
        isVedicContext,
        effectivePulse,
        undefined,
      );
    }
  } else if (shotHeroEngine === 'director_action') {
    const triggerStartNorm = resolveTriggerWordStartNorm(
      scene.words,
      directorSpec.trigger_word,
    );
    drawDirectorFullFrameAction({
      ctx,
      width,
      height,
      spec: directorSpec,
      sceneProgress,
      triggerStartNorm,
      globalSec: globalTimeSec,
      houses: resolveActiveKundliHouses(),
      palette: topicPalette,
      voiceEnergy: effectivePulse,
      hasAiBackdrop: hasAiImage,
      enable3dCharacter,
      onBounds: (bounds) => {
        if (bounds.isKundli) {
          kundliBounds = { top: bounds.top, bottom: bounds.bottom };
        }
      },
    });
  } else if (shotHeroEngine === 'hook_emblem') {
    // Shot 1 Full-Frame Faceless Hero: Glowing Cosmic Zodiac Mandala over calm starfield (never stacked on 3D Saturn)
    drawRoyalVedicCosmicEmblem({
      ctx,
      width,
      height,
      globalSec: globalTimeSec,
      localSec,
      palette: topicPalette,
      voiceEnergy: effectivePulse,
    });
  } else if (shotHeroEngine === 'center_vector' || shotHeroEngine === 'custom_overlay') {
    const renderContext =
      resolvedVisualMode === 'hybrid_kundli' && isVedicContext
        ? scene.context === 'vedic_vivah' || scene.context === 'vedic_brihaspati'
          ? scene.context
          : 'vedic_kundali'
        : scene.context;

    const resolvedHouses =
      renderContext === 'vedic_kundali' ? resolveActiveKundliHouses() : scene.scene.houses || [];

    // Exact Horizontal Centering for ALL Kundli Charts (x = width / 2, symmetrical padding)
    const isKundliVector = !effectiveCustomOverlay && renderContext === 'vedic_kundali';
    const maxKundliHalf = isPortrait
      ? Math.min(width * 0.33, height * 0.16)
      : isSquare
        ? minDim * 0.18
        : Math.min(width * 0.18, height * 0.175);
    const effectiveDrawSize = isKundliVector
      ? Math.round(maxKundliHalf / (0.34 * 1.04))
      : resolvedVisualMode === 'hybrid_kundli'
        ? Math.round(artSize * 1.1)
        : artSize;
    const heroCenterX = width / 2;
    const heroCenterY = isKundliVector
      ? isPortrait
        ? height * 0.395
        : isSquare
          ? height * 0.41
          : height * 0.43
      : artCenterY;

    if (isKundliVector) {
      const s = effectiveDrawSize * 0.34 * 1.04;
      kundliBounds = { top: heroCenterY - s * 1.06, bottom: heroCenterY + s * 1.06 };
    }

    // Voice-RMS Reactive Central Mandala / Halo Aura Glow (edge-less, zero nested box!)
    ctx.save();
    const haloR = effectiveDrawSize * (0.64 + effectivePulse * 0.14);
    const haloGrad = ctx.createRadialGradient(
      heroCenterX,
      heroCenterY,
      effectiveDrawSize * 0.12,
      heroCenterX,
      heroCenterY,
      haloR,
    );
    haloGrad.addColorStop(0, topicPalette.glowRgba);
    haloGrad.addColorStop(0.55, topicPalette.softWashRgba);
    haloGrad.addColorStop(1, 'transparent');
    ctx.globalAlpha = 0.32 + effectivePulse * 0.42;
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(heroCenterX, heroCenterY, haloR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    drawContextVectorArt(
      ctx,
      renderContext,
      resolvedHouses,
      theme,
      style,
      heroCenterX,
      heroCenterY,
      effectiveDrawSize,
      localSec,
      globalTimeSec,
      hasAiImage,
      isVedicContext,
      effectivePulse,
      effectiveCustomOverlay,
    );
  }
  // Note: when shotHeroEngine === 'cinema_3d_space' | 'digital_human_3d' | 'bg_video',
  // Step 3 intentionally renders NOTHING so two primary visual engines NEVER overlap in one shot!
  if (shouldDrawNonBlueprintForeground && shotHeroEngine !== 'blueprint_2d') {
    ctx.restore();
  }

  // 4. Scene Punchline / White Shot Sub-Label:
  // - Never duplicate the top Hook Title Banner on Shot 1 (0.0s - 2.5s)
  // - Always a clean, complete 2–4 word thematic phrase (never a mid-sentence fragment like "हैं..." or "में...")
  // - Strictly positioned ABOVE or BELOW the Kundli diamond bounding box so text NEVER collides with golden Kundli lines
  const hookBannerTitleNorm = isHookShot
    ? (activeHookBannerTitle || extractCoverBadgeTitle(scene, brandName))
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase()
    : '';
  const isHindiCaption =
    /[\u0900-\u097F]/.test(`${scene.cleanCaption} ${scene.cleanNarration}`) ||
    brandLanguage === 'hindi_devanagari';
  const sanitizedSubLabel = sanitizeThematicSubLabel({
    rawCaption: scene.cleanCaption,
    rawKicker: scene.cleanKicker,
    narration: scene.cleanNarration,
    action: directorSpec?.action,
    sceneType: scene.scene.scene_type,
    isHindi: isHindiCaption,
    isVedic: isVedicContext,
    shotIndex: scene.index,
    totalShots: totalScenesCount,
  });
  const cleanCaptionNorm = sanitizedSubLabel.replace(/\s+/g, ' ').trim().toLowerCase();
  const isDuplicateOfHookBanner =
    isHookShot &&
    (globalTimeSec < 2.55 ||
      (Boolean(hookBannerTitleNorm) &&
        (cleanCaptionNorm === hookBannerTitleNorm ||
          cleanCaptionNorm.includes(hookBannerTitleNorm) ||
          hookBannerTitleNorm.includes(cleanCaptionNorm))));

  const structuredCardArchetypes = new Set([
    'myth_vs_reality_card',
    'gemstone_callout_card',
    'rule_checklist_card',
    'comparison_verdict_card',
    'key_takeaway_callout',
  ]);
  const isStructuredCardShot =
    shotHeroEngine === 'custom_cinema_shot' &&
    Boolean(customAnim?.customShotArchetype && structuredCardArchetypes.has(customAnim.customShotArchetype));

  const hasSpokenAudioCaptions = scene.words.length > 0;

  if (
    sanitizedSubLabel &&
    fgAlpha > 0.02 &&
    !hasSpokenAudioCaptions &&
    layoutMode !== 'bullet_list_123' &&
    !isStructuredCardShot &&
    shotHeroEngine !== 'custom_cinema_shot' &&
    shotHeroEngine !== 'blueprint_2d' &&
    !isDuplicateOfHookBanner
  ) {
    let displayHeadline = sanitizedSubLabel;
    if (scene.context === 'cta') {
      const hasUrlOrDanglingPostposition =
        /(www\.|https?:\/\/|\.(com|online|in|org|net)\b|^@)/i.test(displayHeadline) ||
        /(?:[—–\-|:]\s*पर\b|\bपर\s*[!।.?]*$|\bपर\s*जाकर|\bपर\s*जाएं|\bपर\s*जाएँ|[—–\-|:]\s*[!।.?]*$)/i.test(
          displayHeadline,
        ) ||
        (brandWebsiteCta &&
          displayHeadline.trim().toLowerCase() === brandWebsiteCta.trim().toLowerCase());
      if (hasUrlOrDanglingPostposition) {
        displayHeadline = isVedicContext
          ? isHindiCaption
            ? 'सटीक कुंडली विश्लेषण'
            : 'Complete Kundali Analysis'
          : isHindiCaption
            ? 'आज ही जुड़ें'
            : 'Explore More Today';
      }
    }
    const headlineSize = Math.round(isSquare ? minDim * 0.042 : isPortrait ? width * 0.046 : height * 0.046);
    let headlineY =
      (isSquare
        ? height * (hasTicker ? 0.635 : 0.65)
        : isPortrait
          ? height * (hasTicker ? 0.615 : 0.63)
          : height * (hasTicker ? 0.665 : 0.68)) +
      height * headlineShift;

    // Hard Kundli bounding-box collision guard: keep white shot sub-label strictly BELOW or strictly ABOVE the Kundli diamond
    if (kundliBounds) {
      const safeGap = Math.round(headlineSize * 1.1);
      const minBelowY = kundliBounds.bottom + safeGap;
      const maxBeforeKaraokeY = isSquare
        ? height * (hasTicker ? 0.66 : 0.68)
        : isPortrait
          ? height * (hasTicker ? 0.655 : 0.675)
          : height * (hasTicker ? 0.69 : 0.71);
      if (headlineY < minBelowY) {
        if (minBelowY <= maxBeforeKaraokeY) {
          headlineY = minBelowY;
        } else {
          // Place strictly ABOVE the Kundli diamond with safe clearance below the kicker pill
          headlineY = Math.max(
            kickerBottomY + Math.round(headlineSize * 0.95),
            kundliBounds.top - safeGap,
          );
        }
      }
    }

    ctx.save();
    ctx.globalAlpha *= fgAlpha;
    ctx.font = `800 ${headlineSize}px ${STUDIO_FONT_FAMILY}`;
    ctx.fillStyle = style.ink;
    if (style.isDark || hasAiImage) {
      ctx.shadowColor = 'rgba(0,0,0,0.75)';
      ctx.shadowBlur = 4;
    }
    const slideOffset = (1 - easeOutCubic(Math.min(1, localSec / 0.32))) * 22;
    drawOpticallyCenteredText(
      ctx,
      displayHeadline,
      width / 2,
      headlineY + slideOffset,
      width * 0.86,
    );
    ctx.restore();
  }

  // 5. Kinetic Word-by-Word Karaoke Captions (skipped when rendered in Screen-Space HUD by drawBrowserMotionFrame)
  if (!skipCaptions && captionOpacity > 0.02) {
    ctx.save();
    ctx.globalAlpha *= Math.max(0, Math.min(1, captionOpacity));
    if (hasTicker) {
      ctx.translate(0, -Math.round(minDim * 0.038));
    }
    drawKineticKaraokeCaptions(
      ctx,
      scene,
      sceneProgress,
      style,
      width,
      height,
      isPortrait || isSquare,
      activeHookBannerTitle,
      Boolean(isHookShot && globalTimeSec < 2.5 && activeHookBannerTitle),
      effectivePulse,
      rich2dSceneEngineEnabled,
      hasTicker,
      0,
      0,
      hideCaptionsOverride,
      userCaptionPrefs,
    );
    ctx.restore();
  }

  return style;
}

// ---------- Main Frame Composition with 0.42s Smooth Cinematic Cross-Fade Transitions ----------

export const SCENE_TRANSITION_DURATION_SEC = 0.42;

let cachedTransitionCanvas: HTMLCanvasElement | null = null;
function getTransitionScratchCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!cachedTransitionCanvas) {
    cachedTransitionCanvas = document.createElement('canvas');
  }
  if (cachedTransitionCanvas.width !== width || cachedTransitionCanvas.height !== height) {
    cachedTransitionCanvas.width = width;
    cachedTransitionCanvas.height = height;
  }
  return cachedTransitionCanvas;
}

let cachedTransitionBlurCanvas: HTMLCanvasElement | null = null;
function getTransitionBlurCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!cachedTransitionBlurCanvas) {
    cachedTransitionBlurCanvas = document.createElement('canvas');
  }
  const targetW = Math.max(24, Math.round(width));
  const targetH = Math.max(24, Math.round(height));
  if (cachedTransitionBlurCanvas.width !== targetW || cachedTransitionBlurCanvas.height !== targetH) {
    cachedTransitionBlurCanvas.width = targetW;
    cachedTransitionBlurCanvas.height = targetH;
  }
  return cachedTransitionBlurCanvas;
}

export interface DualFrameCrossDissolveParams<TStyle = unknown> {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  progress: number;
  transition?: string;
  drawPrev: (targetCtx: CanvasRenderingContext2D) => TStyle;
  drawNext: (targetCtx: CanvasRenderingContext2D) => TStyle;
  scratchCanvas?: HTMLCanvasElement | null;
  blurCanvas?: HTMLCanvasElement | null;
}

/**
 * Composites outgoing (`prev`) and incoming (`next`) scene frames via true dual-frame
 * `globalAlpha` cross-dissolve (with optional zoom scale and lightweight downscaled bilinear
 * blur for `blur_dissolve`), eliminating split-phase dark-veil flashes.
 */
export function compositeDualFrameCrossDissolve<TStyle = unknown>(
  params: DualFrameCrossDissolveParams<TStyle>,
): TStyle {
  const { ctx, width, height, progress, transition, drawPrev, drawNext } = params;
  const t = clamp01(progress);
  const eased = easeInOutCubic(t);
  const isFlash = transition === 'flash_impact';
  const isZoom = transition === 'zoom_through' || transition === 'zoom_dissolve';
  const isBlur = transition === 'blur_dissolve';

  const blurPulse = isBlur ? Math.sin(t * Math.PI) : 0;
  const outScale = isZoom ? 1 + eased * 0.065 : 1.0;
  const inScale = isZoom ? 0.945 + eased * 0.055 : 1.0;

  const drawCenteredScaled = (
    sourceCanvas: CanvasRenderingContext2D['canvas'],
    scale: number,
    alpha: number,
    blurredCanvas?: HTMLCanvasElement | null,
    blurStrength = 0,
  ) => {
    const drawSource = (() => {
      if (!blurredCanvas || blurStrength <= 0.02) return sourceCanvas;
      const bCtx = blurredCanvas.getContext('2d');
      if (!bCtx) return sourceCanvas;
      // Lightweight bilinear blur via fractional downscale into offscreen buffer (~2.2x reduction max to avoid halo silhouettes)
      const divisor = 1 + blurStrength * 2.2;
      const sampleW = Math.max(24, Math.min(blurredCanvas.width, Math.round(width / divisor)));
      const sampleH = Math.max(24, Math.min(blurredCanvas.height, Math.round(height / divisor)));
      bCtx.save();
      bCtx.setTransform(1, 0, 0, 1, 0, 0);
      bCtx.globalAlpha = 1;
      bCtx.globalCompositeOperation = 'source-over';
      bCtx.imageSmoothingEnabled = true;
      bCtx.clearRect(0, 0, blurredCanvas.width, blurredCanvas.height);
      bCtx.drawImage(sourceCanvas, 0, 0, width, height, 0, 0, sampleW, sampleH);
      bCtx.restore();
      return { canvas: blurredCanvas, sampleW, sampleH };
    })();

    ctx.save();
    ctx.globalAlpha = clamp01(alpha);
    ctx.imageSmoothingEnabled = true;
    if (Math.abs(scale - 1) > 0.0005) {
      ctx.translate(width / 2, height / 2);
      ctx.scale(scale, scale);
      ctx.translate(-width / 2, -height / 2);
    }
    if ('sampleW' in drawSource) {
      ctx.drawImage(
        drawSource.canvas,
        0,
        0,
        drawSource.sampleW,
        drawSource.sampleH,
        0,
        0,
        width,
        height,
      );
    } else {
      ctx.drawImage(drawSource, 0, 0, width, height);
    }
    ctx.restore();
  };

  const scratch = params.scratchCanvas !== undefined ? params.scratchCanvas : getTransitionScratchCanvas(width, height);
  const sCtx = scratch?.getContext('2d') ?? null;
  const blurBuf =
    params.blurCanvas !== undefined
      ? params.blurCanvas
      : isBlur
        ? getTransitionBlurCanvas(Math.round(width * 0.5), Math.round(height * 0.5))
        : null;

  // 1. Render incoming (`next`) scene cleanly on target canvas at alpha = 1
  ctx.save();
  if (Math.abs(inScale - 1) > 0.0005) {
    ctx.translate(width / 2, height / 2);
    ctx.scale(inScale, inScale);
    ctx.translate(-width / 2, -height / 2);
  }
  const activeStyle = drawNext(ctx);
  ctx.restore();

  // Apply gentle downscaled blur veil over incoming frame during midpoint of `blur_dissolve`
  if (isBlur && blurPulse > 0.02 && scratch && sCtx && blurBuf) {
    sCtx.save();
    sCtx.setTransform(1, 0, 0, 1, 0, 0);
    sCtx.globalAlpha = 1;
    sCtx.globalCompositeOperation = 'source-over';
    sCtx.clearRect(0, 0, scratch.width, scratch.height);
    drawNext(sCtx);
    sCtx.restore();
    drawCenteredScaled(scratch, inScale, Math.min(0.65, blurPulse * 0.65), blurBuf, blurPulse * 0.72);
  }

  // 2. Render outgoing (`prev`) scene into offscreen scratch buffer and cross-dissolve
  //    For `flash_impact`, snap outgoing away swiftly by t=0.22 so incoming characters are 100% opaque almost immediately!
  const prevFadeAlpha = isFlash ? Math.max(0, 1 - t / 0.22) : 1 - eased;
  if (scratch && sCtx && prevFadeAlpha > 0.005) {
    sCtx.save();
    sCtx.setTransform(1, 0, 0, 1, 0, 0);
    sCtx.globalAlpha = 1;
    sCtx.globalCompositeOperation = 'source-over';
    sCtx.shadowColor = 'transparent';
    sCtx.shadowBlur = 0;
    sCtx.clearRect(0, 0, scratch.width, scratch.height);
    drawPrev(sCtx);
    sCtx.restore();

    drawCenteredScaled(scratch, outScale, prevFadeAlpha, blurBuf, blurPulse);
  }

  // 3. Brief subtle warm optical flash ONLY at the shot boundary for `flash_impact` (never washes out characters!)
  if (isFlash) {
    const flashAlpha = Math.pow(Math.max(0, 1 - Math.abs(t * 2 - 1)), 2) * 0.14;
    if (flashAlpha > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 246, 224, ${flashAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  }

  return activeStyle;
}

export interface DrawBrowserFrameParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timeSec: number;
  totalDurationSec: number;
  scenes: CompiledTimelineScene[];
  theme: BrowserMotionThemeId;
  brand: CreatorBrandProfile;
  logoImage: HTMLImageElement | null;
  globalBgImage: HTMLImageElement | null;
  sceneImages?: Map<number, HTMLImageElement>;
  sceneVideos?: Map<number, HTMLVideoElement>;
  audioPulse?: number;
  voiceEnvelope?: Float32Array | null;
  bgmEnvelope?: Float32Array | null;
  hasVoiceAudio?: boolean;
  lipSyncTrack?: LipSyncVisemeTrack | null;
  enableOutro?: boolean;
  tickerText?: string;
  enableLowerThird?: boolean;
  styleVariant?: VideoStyleVariant;
  visualStyleMode?: CinemaVisualStyleMode;
  enable3dCharacter?: boolean;
  activeVisualSkill?: CustomVisualSkillProfile | null;
  customGraphics?: CustomUploadedGraphic[];
  customOverlayImages?: Map<string, HTMLImageElement>;
  rich2dSceneEngineEnabled?: boolean;
  renderMode?: BlueprintRenderMode;
  glowIntensityOverride?: number;
  isFinalExport?: boolean;
  exportFullRes3d?: boolean;
  assetLibraryMedia?: Record<string, unknown> | null;
  allowDebugPills?: boolean;
}

export function drawBrowserMotionFrame(params: DrawBrowserFrameParams): void {
  const {
    ctx,
    width,
    height,
    timeSec,
    totalDurationSec,
    scenes,
    theme,
    brand,
    logoImage,
    globalBgImage,
    sceneImages,
    sceneVideos,
    audioPulse = 0,
    voiceEnvelope = null,
    bgmEnvelope = null,
    hasVoiceAudio = false,
    lipSyncTrack = null,
    enableOutro = false,
    tickerText = '',
    enableLowerThird = false,
    styleVariant,
    visualStyleMode = 'auto_cinema_mix',
    enable3dCharacter,
    activeVisualSkill = null,
    customGraphics,
    customOverlayImages,
    rich2dSceneEngineEnabled = true,
    renderMode,
    glowIntensityOverride,
    isFinalExport = false,
    exportFullRes3d = false,
    assetLibraryMedia = null,
    allowDebugPills = false,
  } = params;

  const frameSafeLayout = resolveMultiFormatSafeZoneLayout(width, height);
  const isSquare = frameSafeLayout.isSquare;
  const isPortrait = frameSafeLayout.isPortrait;
  const minDim = frameSafeLayout.minDim;
  const clampedTime = Math.max(0, Math.min(totalDurationSec, timeSec));
  const isVedicBrand = brand.visualPreset === 'vedic_astrology';
  const hasTicker = tickerText.trim().length > 0;

  // Optional 3.5s Animated End-Screen Outro CTA Card
  const mainEndSec = scenes.length > 0 ? scenes[scenes.length - 1].endSec : totalDurationSec;
  if (enableOutro && clampedTime >= mainEndSec && totalDurationSec > mainEndSec + 0.2) {
    const outroLocalSec = Math.max(0, clampedTime - mainEndSec);
    const lastBg =
      scenes.length > 0
        ? sceneImages?.get(scenes[scenes.length - 1].index) ?? globalBgImage
        : globalBgImage;
    drawAnimatedOutroEndScreen({
      ctx,
      width,
      height,
      outroLocalSec,
      globalTimeSec: clampedTime,
      theme,
      brand,
      logoImage,
      bgImage: lastBg,
      audioPulse,
      styleVariant,
    });

    // Subtle thin golden progress line along the bottom edge (finishes cleanly to 100%)
    const bottomBarH = Math.max(4, Math.round(height * 0.0038));
    const progressRatio = clamp01(clampedTime / Math.max(0.1, totalDurationSec));
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(0, height - bottomBarH, width, bottomBarH);
    const goldProg = ctx.createLinearGradient(0, 0, width, 0);
    goldProg.addColorStop(0, '#F59E0B');
    goldProg.addColorStop(0.55, '#FDE68A');
    goldProg.addColorStop(1, '#FBBF24');
    ctx.shadowColor = 'rgba(251, 191, 36, 0.65)';
    ctx.shadowBlur = 4;
    ctx.fillStyle = goldProg;
    ctx.fillRect(0, height - bottomBarH, width * progressRatio, bottomBarH);
    ctx.restore();
    return;
  }

  const activeIdx = Math.max(
    0,
    scenes.findIndex((s) => clampedTime >= s.startSec && clampedTime < s.endSec),
  );
  const activeScene =
    scenes.find((s) => clampedTime >= s.startSec && clampedTime < s.endSec) ||
    scenes[scenes.length - 1];
  if (!activeScene) return;

  const localSec = Math.max(0, clampedTime - activeScene.startSec);
  const prevScene = activeScene.index > 0 ? scenes[activeScene.index - 1] : null;
  const activeBg = sceneImages?.get(activeScene.index) ?? globalBgImage;
  const prevBg = prevScene ? sceneImages?.get(prevScene.index) ?? globalBgImage : null;
  const activeVideo = sceneVideos?.get(activeScene.index) ?? null;
  const prevVideo = prevScene ? sceneVideos?.get(prevScene.index) ?? null : null;

  const HOOK_BANNER_DURATION_SEC = 2.5;
  const firstSceneBp = scenes.length > 0 ? scenes[0].scene.customAnim?.blueprintShot : undefined;
  const shot1CoverTitle =
    scenes.length > 0
      ? firstSceneBp
        ? firstSceneBp.hideTitle === true || firstSceneBp.hideHud === true
          ? ''
          : (firstSceneBp.title || '').trim()
        : extractCoverBadgeTitle(scenes[0], brand.brandName)
      : '';
  const isHookBannerActive =
    clampedTime >= 0 && clampedTime < HOOK_BANNER_DURATION_SEC && Boolean(shot1CoverTitle);

  const activeSceneCaptionClearanceText =
    activeScene.cleanCaption ||
    activeScene.scene.caption ||
    activeScene.scene.narration ||
    activeScene.cleanNarration ||
    '';
  const resolveShotFooterMetrics = (targetScene: CompiledTimelineScene, sceneLocalSec: number) => {
    const bpHud = targetScene.scene.customAnim?.blueprintShot;
    const hideHud = bpHud?.hideHud === true;
    const bName = resolveEffectiveBrandText(brand);
    const ctaTxt = resolveEffectiveFooterText(brand);
    const pMode: BrandPlacementMode = brand.placementMode || 'always_on';
    const totalScenesCnt = Math.max(1, scenes.length);
    const isLast = targetScene.index >= totalScenesCnt - 1;
    const isFinalCta = targetScene.context === 'cta' || targetScene.scene.scene_type === 'cta_seal';
    const textForCta = `${targetScene.cleanCaption || ''} ${targetScene.scene.narration || ''} ${targetScene.cleanKicker || ''}`;
    const isNaturalCta =
      isFinalCta ||
      isLast ||
      /(subscribe|follow|comment|visit|website|link\s+in\s+bio|share|save\s+this|dm\s+us|सब्सक्राइब|फॉलो|विजिट|वेबसाइट|लिंक|जुड़ें|संपर्क|कमेंट\s*करें)/i.test(
        textForCta,
      ) ||
      (bName.length >= 3 && textForCta.toLowerCase().includes(bName.toLowerCase()));
    const cShotSet = new Set<number>();
    if (pMode === 'custom_shot_placement') {
      const rawC = (brand.customBrandShots || '').trim();
      if (!rawC) {
        cShotSet.add(0);
        cShotSet.add(totalScenesCnt - 1);
      } else {
        for (const tok of rawC.toLowerCase().split(/[\s,;]+/)) {
          if (!tok) continue;
          if (tok === 'first' || tok === 'intro' || tok === 'start') cShotSet.add(0);
          else if (tok === 'last' || tok === 'end' || tok === 'outro' || tok === 'cta') cShotSet.add(totalScenesCnt - 1);
          else {
            const pNum = Number.parseInt(tok.replace(/[^\d]/g, ''), 10);
            if (Number.isFinite(pNum) && pNum >= 1 && pNum <= totalScenesCnt) cShotSet.add(pNum - 1);
          }
        }
      }
    }
    const vis = resolveBrandPlacementVisibility({
      placementMode: pMode,
      sceneIndex: targetScene.index,
      totalScenesCount: totalScenesCnt,
      localSec: sceneLocalSec,
      sceneDurationSec: targetScene.durationSec,
      isFinalCtaShot: isFinalCta,
      isNaturalCtaMoment: isNaturalCta,
      hasCtaText: Boolean(ctaTxt),
      customShotSet: cShotSet,
    });
    const normHost = ctaTxt
      .toLowerCase()
      .replace(/^https?:\/\//i, '')
      .replace(/^www\./i, '')
      .replace(/\/+$/g, '')
      .trim();
    const hasDupUrl = (cand: string): boolean => {
      if (!normHost || normHost.length < 4) return false;
      return cand
        .toLowerCase()
        .replace(/^https?:\/\//i, '')
        .replace(/^www\./i, '')
        .trim()
        .includes(normHost);
    };
    const fCfg = bpHud?.footerHandleConfig;
    const hideFooterExplicit = fCfg?.show === false || brand.hideBrandBadge === true;
    const willCta = !hideHud && !hideFooterExplicit && vis.showWebsiteCtaPill && Boolean(ctaTxt) && vis.brandOverlayAlpha >= 0.04;
    const willTicker = !hideHud && !hideFooterExplicit && hasTicker && !(vis.showWebsiteCtaPill && tickerText && hasDupUrl(tickerText));
    const tickerHasInd = hasIndicScript(tickerText);
    const tBandH = willTicker ? Math.round(minDim * (tickerHasInd ? 0.060 : 0.052)) : 0;
    const cFontSz = Math.round(isSquare ? minDim * 0.025 : isPortrait ? width * 0.025 : height * 0.026);
    const cPadY = Math.round(cFontSz * 0.28);
    const cIndic = computeIndicVerticalMetrics(ctaTxt, cFontSz, {
      basePadY: cPadY,
      basePillHeightMult: 1.55,
    });
    const cEstPillH = cIndic.pillMinHeight + cIndic.padY * 2;
    const bEdgePad = Math.max(10, Math.round(height * 0.014));
    const maxSafeFY = willTicker ? height - tBandH - cEstPillH * 0.5 - 8 : height - cEstPillH * 0.5 - bEdgePad;
    const minSafeFY = Math.min(maxSafeFY, Math.round(height * 0.885 + cEstPillH * 0.5));
    const expFY =
      typeof fCfg?.y === 'number' && Number.isFinite(fCfg.y)
        ? Math.max(minSafeFY, Math.min(maxSafeFY, (Math.abs(fCfg.y) > 1.5 ? fCfg.y / 100 : fCfg.y) * height))
        : null;
    const preferredFooterY =
      expFY !== null ? expFY : height * frameSafeLayout.footerCtaYNorm;
    const cCenterY = computeSafeFooterCenterY({
      height,
      pillHeight: cEstPillH,
      preferredCenterY: preferredFooterY,
      captionBottomY: height * (isPortrait ? 0.875 : 0.875),
      minGapPx: Math.max(8, Math.round(height * 0.008)),
      bottomEdgeMarginPx: willTicker ? tBandH + 8 : bEdgePad,
    });
    const footerTopY = willCta ? Math.round(cCenterY - cEstPillH * 0.5) : willTicker ? Math.round(height - tBandH) : 0;
    return {
      hasVisibleFooterHandle: willTicker || willCta,
      reservedBottomFooterTopY: footerTopY,
    };
  };
  const preSceneFooterMetrics = resolveShotFooterMetrics(activeScene, localSec);

  const customProps = {
    totalScenesCount: scenes.length,
    visualStyleMode,
    enable3dCharacter,
    visualPreset: brand.visualPreset,
    brandWebsiteCta: resolveEffectiveFooterText(brand),
    brandName: resolveEffectiveBrandText(brand),
    brandLanguage: brand.language,
    brandLogoImage: brand.hideBrandBadge === true ? null : logoImage,
    brandLogoUrl: brand.hideBrandBadge === true ? '' : brand.logoUrl || '',
    hasVoiceAudio,
    voiceEnvelope,
    bgmEnvelope,
    lipSyncTrack,
    activeVisualSkill,
    customGraphics,
    customOverlayImages,
    activeHookBannerTitle: isHookBannerActive ? shot1CoverTitle : '',
    rich2dSceneEngineEnabled,
    renderMode,
    glowIntensityOverride,
    captionClearanceText: activeSceneCaptionClearanceText,
    hasVisibleFooterHandle: preSceneFooterMetrics.hasVisibleFooterHandle,
    reservedBottomFooterTopY: preSceneFooterMetrics.reservedBottomFooterTopY,
    hideCaptionsOverride: brand.hideCaptions === true,
    userCaptionPrefs: {
      design: brand.captionPillDesign,
      scale: brand.captionScale,
      position: brand.captionPosition,
      yOffsetPercent: brand.captionYOffsetPercent,
    },
    isFinalExport,
    exportFullRes3d,
    assetLibraryMedia,
    allowDebugPills,
  };

  let activeStyle: ThemeVisualStyle;

  // Zero-Ghosting Crisp Cut & Split-Phase Cinematic Transitions:
  // Default EVERY shot boundary to a crisp `cut` unless an explicit transition (`smooth_fade`, `slide_left`, `zoom_through`, `flash_impact`) is set.
  const activeHasBlueprintShot = Boolean(activeScene.scene.customAnim?.blueprintShot);
  const explicitBpTransition = activeScene.scene.customAnim?.blueprintShot?.transition;
  const isHardCut = !explicitBpTransition || explicitBpTransition === 'cut';
  const maxTransitionCapSec =
    explicitBpTransition === 'flash_impact'
      ? 0.26
      : activeHasBlueprintShot
        ? 0.42
        : SCENE_TRANSITION_DURATION_SEC;
  const effectiveTransitionSec =
    prevScene && !isHardCut
      ? Math.min(
          maxTransitionCapSec,
          Math.max(0.04, Math.min(prevScene.durationSec, activeScene.durationSec) * 0.20),
          Math.min(prevScene.durationSec, activeScene.durationSec) * 0.25,
        )
      : 0;
  const prevPrevBlueprintShot =
    prevScene && prevScene.index > 0
      ? scenes[prevScene.index - 1]?.scene.customAnim?.blueprintShot ?? null
      : null;
  const prevBlueprintShot = prevScene?.scene.customAnim?.blueprintShot ?? null;

  // Preserve caller's existing DOMMatrix transform (e.g. live preview scale from BrowserMp4ExportPanel)
  // so 9:16 and 16:9 live canvas previews frame 1:1 identically to full-resolution MP4 exports.
  const callerTransform = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
  if (callerTransform && typeof ctx.setTransform === 'function') {
    ctx.setTransform(callerTransform);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  if ('filter' in ctx) ctx.filter = 'none';
  ctx.clearRect(0, 0, width, height);

  // Unconditionally flush transition scratch buffer on hard cuts and at the first frame of every shot
  if (isHardCut || localSec < 0.04) {
    const scratchFlush = getTransitionScratchCanvas(width, height);
    const fCtx = scratchFlush?.getContext('2d');
    if (fCtx && scratchFlush) {
      fCtx.setTransform(1, 0, 0, 1, 0, 0);
      fCtx.globalAlpha = 1;
      fCtx.globalCompositeOperation = 'source-over';
      fCtx.shadowColor = 'transparent';
      fCtx.shadowBlur = 0;
      fCtx.clearRect(0, 0, scratchFlush.width, scratchFlush.height);
    }
  }

  if (prevScene && localSec < effectiveTransitionSec && !isHardCut) {
    const t = clamp01(localSec / effectiveTransitionSec);
    const easedMotion = easeInOutCubic(t);
    const isCrossDissolveFamily =
      explicitBpTransition === 'zoom_through' ||
      explicitBpTransition === 'smooth_fade' ||
      explicitBpTransition === 'blur_dissolve';
    const isWipeFamily =
      explicitBpTransition === 'wipe_right' ||
      explicitBpTransition === 'slide_left' ||
      explicitBpTransition === 'wipe_up' ||
      explicitBpTransition === 'iris_circle';
    const shouldFadeHudDuringTransition =
      isCrossDissolveFamily ||
      isWipeFamily ||
      explicitBpTransition === 'whip_pan' ||
      explicitBpTransition === 'glitch_cut' ||
      explicitBpTransition === 'light_leak' ||
      explicitBpTransition === 'zoom_blur';
    // Prevent double-text ghosting during cross-dissolves AND mid-word badge slicing during hard wipes:
    // fade outgoing HUD text/badges/cards cleanly to 0 by t = 0.28, then bring incoming HUD in cleanly from t = 0.28 -> 0.60.
    const prevHudAlpha = shouldFadeHudDuringTransition ? Math.max(0, 1 - t / 0.28) : 1;
    const nextHudAlpha = shouldFadeHudDuringTransition ? clamp01((t - 0.28) / 0.32) : 1;
    const drawPrev = (targetCtx: CanvasRenderingContext2D = ctx) =>
      drawSingleSceneLayer({
        ctx: targetCtx,
        width,
        height,
        scene: prevScene,
        localSec: prevScene.durationSec,
        globalTimeSec: clampedTime,
        theme,
        bgImage: prevBg,
        bgVideo: prevVideo,
        isVedicBrand,
        audioPulse,
        hasTicker,
        styleVariant,
        ...customProps,
        captionClearanceText:
          prevScene.cleanCaption ||
          prevScene.scene.caption ||
          prevScene.scene.narration ||
          prevScene.cleanNarration ||
          '',
        characterOpacity: 1,
        foregroundOpacity: 1,
        hudOverlayOpacity: prevHudAlpha,
        skipCaptions: true,
        prevBlueprintShot: prevPrevBlueprintShot,
      });
    const drawNext = (targetCtx: CanvasRenderingContext2D = ctx) =>
      drawSingleSceneLayer({
        ctx: targetCtx,
        width,
        height,
        scene: activeScene,
        localSec,
        globalTimeSec: clampedTime,
        theme,
        bgImage: activeBg,
        bgVideo: activeVideo,
        isVedicBrand,
        audioPulse,
        hasTicker,
        styleVariant,
        ...customProps,
        characterOpacity: 1,
        foregroundOpacity: 1,
        hudOverlayOpacity: nextHudAlpha,
        skipCaptions: true,
        prevBlueprintShot,
      });

    if (explicitBpTransition === 'slide_left') {
      // Crisp hard-clipped opaque wipe right->left (ZERO translucent ghosting!)
      const slideSeamX = Math.round(width * (1 - easedMotion));
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, Math.max(0, slideSeamX), height);
      ctx.clip();
      drawPrev();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(Math.max(0, slideSeamX), 0, Math.max(0, width - slideSeamX), height);
      ctx.clip();
      activeStyle = drawNext();
      ctx.restore();
    } else if (explicitBpTransition === 'wipe_right') {
      // Crisp hard-clipped opaque wipe left->right
      const seamX = Math.round(width * easedMotion);
      ctx.save();
      ctx.beginPath();
      ctx.rect(seamX, 0, Math.max(0, width - seamX), height);
      ctx.clip();
      drawPrev();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, Math.max(0, seamX), height);
      ctx.clip();
      activeStyle = drawNext();
      ctx.restore();
    } else if (explicitBpTransition === 'wipe_up') {
      // Crisp hard-clipped vertical wipe bottom->top
      const seamY = Math.round(height * (1 - easedMotion));
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, Math.max(0, seamY));
      ctx.clip();
      drawPrev();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, seamY, width, Math.max(0, height - seamY));
      ctx.clip();
      activeStyle = drawNext();
      ctx.restore();
    } else if (explicitBpTransition === 'iris_circle') {
      // Classic cartoon/cinematic expanding circular iris wipe (100% opaque inside & outside)
      const maxR = Math.hypot(width * 0.5, height * 0.5) * 1.06;
      const curR = Math.max(2, maxR * easedMotion);
      ctx.save();
      drawPrev();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(width * 0.5, height * 0.5, curR, 0, Math.PI * 2);
      ctx.clip();
      activeStyle = drawNext();
      ctx.restore();

      // Subtle dark crisp iris ring border during expansion
      if (easedMotion > 0.02 && easedMotion < 0.98) {
        ctx.save();
        ctx.strokeStyle = 'rgba(7, 10, 18, 0.72)';
        ctx.lineWidth = Math.max(3, Math.round(Math.min(width, height) * 0.006));
        ctx.beginPath();
        ctx.arc(width * 0.5, height * 0.5, curR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else if (explicitBpTransition === 'whip_pan') {
      // High-energy horizontal whip-pan: hard-clipped outgoing slides off left while incoming slides in from right (zero overlap / zero blank gap)
      const panOffset = Math.round(width * easedMotion);
      const prevVisibleW = Math.max(0, width - panOffset);
      if (prevVisibleW > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, prevVisibleW, height);
        ctx.clip();
        ctx.translate(-panOffset, 0);
        drawPrev();
        ctx.restore();
      }

      if (panOffset > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(prevVisibleW, 0, Math.max(0, width - prevVisibleW), height);
        ctx.clip();
        ctx.translate(prevVisibleW, 0);
        activeStyle = drawNext();
        ctx.restore();
      } else {
        activeStyle = drawNext();
      }

      // Soft linear-gradient horizontal speed streaks peaking at the whip midpoint
      const streakPeak = Math.sin(t * Math.PI);
      const streakAlpha = streakPeak * 0.22;
      if (streakAlpha > 0.02) {
        ctx.save();
        if (typeof ctx.createLinearGradient === 'function') {
          const sGrad = ctx.createLinearGradient(0, 0, width, 0);
          sGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
          sGrad.addColorStop(0.28, `rgba(255, 255, 255, ${(streakAlpha * 0.85).toFixed(3)})`);
          sGrad.addColorStop(0.5, `rgba(255, 255, 255, ${streakAlpha.toFixed(3)})`);
          sGrad.addColorStop(0.72, `rgba(255, 255, 255, ${(streakAlpha * 0.85).toFixed(3)})`);
          sGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = sGrad;
        } else {
          ctx.fillStyle = `rgba(255, 255, 255, ${(streakAlpha * 0.65).toFixed(3)})`;
        }
        const bandH = Math.max(4, height * 0.012);
        for (let b = 0; b < 5; b++) {
          const by = ((b + 0.5) / 5) * height - bandH * 0.5;
          ctx.fillRect(0, by, width, bandH);
        }
        ctx.restore();
      }
    } else if (explicitBpTransition === 'glitch_cut') {
      // Crisp horizontal scanline slice glitch swap: render prev once + next once into scratch buffer (2 passes instead of 13!)
      const sliceCount = 12;
      const sliceH = Math.ceil(height / sliceCount);
      activeStyle = drawPrev();
      const glitchScratch = getTransitionScratchCanvas(width, height);
      const glitchCtx = glitchScratch?.getContext('2d') ?? null;
      const pulseEdge = Math.sin(t * Math.PI);
      if (glitchScratch && glitchCtx) {
        glitchCtx.save();
        glitchCtx.setTransform(1, 0, 0, 1, 0, 0);
        glitchCtx.globalAlpha = 1;
        glitchCtx.globalCompositeOperation = 'source-over';
        glitchCtx.shadowColor = 'transparent';
        glitchCtx.shadowBlur = 0;
        glitchCtx.clearRect(0, 0, glitchScratch.width, glitchScratch.height);
        activeStyle = drawNext(glitchCtx);
        glitchCtx.restore();
        for (let s = 0; s < sliceCount; s++) {
          const hash = Math.abs(Math.sin((s + 1) * 19.37 + Math.floor(t * 14) * 7.13));
          const showNext = t > 0.52 ? true : t < 0.12 ? false : hash < easedMotion;
          if (!showNext) continue;
          const jitterX = Math.round((hash - 0.5) * pulseEdge * width * 0.085);
          const sy = s * sliceH;
          const sh = Math.min(sliceH + 1, Math.max(0, height - sy));
          if (sh <= 0) continue;
          ctx.drawImage(glitchScratch, 0, sy, width, sh, jitterX, sy, width, sh);
        }
        // Subtle midpoint chromatic strip offset echo (zero extra scene draws)
        if (pulseEdge > 0.15) {
          const bandH = Math.max(6, Math.round(height * 0.032));
          const bandA = Math.round(height * ((t * 2.7 + 0.18) % 0.85));
          const bandB = Math.round(height * ((1 - t * 2.1 + 0.35) % 0.85));
          const shiftX = Math.round(pulseEdge * width * 0.032);
          ctx.save();
          ctx.globalAlpha = pulseEdge * 0.24;
          ctx.drawImage(glitchScratch, 0, bandA, width, bandH, shiftX, bandA, width, bandH);
          ctx.drawImage(glitchScratch, 0, bandB, width, bandH, -shiftX, bandB, width, bandH);
          ctx.restore();
        }
      } else {
        for (let s = 0; s < sliceCount; s++) {
          const hash = Math.abs(Math.sin((s + 1) * 19.37 + Math.floor(t * 14) * 7.13));
          const showNext = t > 0.52 ? true : t < 0.12 ? false : hash < easedMotion;
          const jitterX = Math.round((hash - 0.5) * pulseEdge * width * 0.085);
          const sy = s * sliceH;
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, sy, width, sliceH + 1);
          ctx.clip();
          ctx.translate(jitterX, 0);
          if (showNext) {
            activeStyle = drawNext();
          } else {
            activeStyle = drawPrev();
          }
          ctx.restore();
        }
      }
      // Subtle cyan/magenta digital scanline edge accent near midpoint
      if (pulseEdge > 0.15) {
        ctx.save();
        ctx.fillStyle = `rgba(56, 189, 248, ${(pulseEdge * 0.18).toFixed(3)})`;
        ctx.fillRect(0, Math.round(height * ((t * 3.1) % 1)), width, Math.max(3, height * 0.012));
        ctx.fillStyle = `rgba(244, 63, 94, ${(pulseEdge * 0.16).toFixed(3)})`;
        ctx.fillRect(0, Math.round(height * ((1 - t * 2.4 + 1) % 1)), width, Math.max(2, height * 0.009));
        ctx.restore();
      }
    } else if (explicitBpTransition === 'light_leak') {
      // Modern Reels light_leak: cross-dissolve base + additive ('screen') sweeping diagonal amber/gold flare peaking at sin(t * PI)
      activeStyle = compositeDualFrameCrossDissolve({
        ctx,
        width,
        height,
        progress: t,
        transition: explicitBpTransition,
        drawPrev,
        drawNext,
      });
      const flarePeak = Math.sin(t * Math.PI);
      if (flarePeak > 0.02) {
        const fx = width * (-0.18 + 1.36 * easedMotion);
        const fy = height * (0.16 + 0.68 * easedMotion);
        const flareR = Math.max(width, height) * 0.85;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        if (typeof ctx.createRadialGradient === 'function') {
          const grad = ctx.createRadialGradient(fx, fy, 0, fx, fy, flareR);
          grad.addColorStop(0, `rgba(255, 244, 214, ${(flarePeak * 0.78).toFixed(3)})`);
          grad.addColorStop(0.36, `rgba(251, 191, 36, ${(flarePeak * 0.54).toFixed(3)})`);
          grad.addColorStop(0.72, `rgba(249, 115, 22, ${(flarePeak * 0.24).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = `rgba(251, 191, 36, ${(flarePeak * 0.42).toFixed(3)})`;
        }
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    } else if (explicitBpTransition === 'zoom_blur') {
      // Modern Shorts zoom_blur: GPU-accelerated bilinear concentric scaled echoes (1.04x, 1.10x, 1.18x) via scratch canvas
      const pulse = Math.sin(t * Math.PI);
      const scratch = getTransitionScratchCanvas(width, height);
      const sCtx = scratch?.getContext('2d') ?? null;
      if (scratch && sCtx && pulse > 0.04) {
        const inScale = 0.94 + 0.06 * easedMotion;
        const outScale = 1 + easedMotion * 0.09;
        const echoScales = [1.04, 1.10, 1.18] as const;
        const echoWeights = [0.24, 0.16, 0.09] as const;

        // 1. Render incoming scene once onto scratch + composite base & radial zoom echoes
        sCtx.save();
        sCtx.setTransform(1, 0, 0, 1, 0, 0);
        sCtx.globalAlpha = 1;
        sCtx.globalCompositeOperation = 'source-over';
        sCtx.shadowColor = 'transparent';
        sCtx.shadowBlur = 0;
        sCtx.clearRect(0, 0, scratch.width, scratch.height);
        activeStyle = drawNext(sCtx);
        sCtx.restore();

        const stampCentered = (scaleMul: number, alphaVal: number) => {
          if (alphaVal <= 0.005) return;
          ctx.save();
          ctx.globalAlpha = clamp01(alphaVal);
          ctx.imageSmoothingEnabled = true;
          ctx.translate(width * 0.5, height * 0.5);
          ctx.scale(scaleMul, scaleMul);
          ctx.translate(-width * 0.5, -height * 0.5);
          ctx.drawImage(scratch, 0, 0, width, height);
          ctx.restore();
        };

        stampCentered(inScale, 1);
        for (let ei = 0; ei < echoScales.length; ei++) {
          stampCentered(inScale * echoScales[ei], echoWeights[ei] * pulse * easedMotion);
        }

        // 2. Render outgoing scene once into scratch & fade with concentric outward zoom echoes
        const prevAlpha = 1 - easedMotion;
        if (prevAlpha > 0.01) {
          sCtx.save();
          sCtx.setTransform(1, 0, 0, 1, 0, 0);
          sCtx.globalAlpha = 1;
          sCtx.globalCompositeOperation = 'source-over';
          sCtx.shadowColor = 'transparent';
          sCtx.shadowBlur = 0;
          sCtx.clearRect(0, 0, scratch.width, scratch.height);
          drawPrev(sCtx);
          sCtx.restore();

          stampCentered(outScale, prevAlpha);
          for (let ei = 0; ei < echoScales.length; ei++) {
            stampCentered(outScale * echoScales[ei], echoWeights[ei] * pulse * prevAlpha);
          }
        }
      } else {
        activeStyle = compositeDualFrameCrossDissolve({
          ctx,
          width,
          height,
          progress: t,
          transition: 'zoom_through',
          drawPrev,
          drawNext,
        });
      }
    } else {
      // TRUE ALPHA CROSS-DISSOLVE (`crossfade`, `smooth_fade`, `zoom_through`, `zoom_dissolve`, `blur_dissolve`, `flash_impact`):
      activeStyle = compositeDualFrameCrossDissolve({
        ctx,
        width,
        height,
        progress: t,
        transition: explicitBpTransition,
        drawPrev,
        drawNext,
      });
    }
  } else {
    // Clear any stale transition scratch buffer on steady / cut frames (zero frame-carry ghosting)
    if (cachedTransitionCanvas) {
      const staleCtx = cachedTransitionCanvas.getContext('2d');
      staleCtx?.clearRect(0, 0, cachedTransitionCanvas.width, cachedTransitionCanvas.height);
    }
    if (cachedTransitionBlurCanvas) {
      const staleBlurCtx = cachedTransitionBlurCanvas.getContext('2d');
      staleBlurCtx?.clearRect(0, 0, cachedTransitionBlurCanvas.width, cachedTransitionBlurCanvas.height);
    }
    ctx.save();
    activeStyle = drawSingleSceneLayer({
      ctx,
      width,
      height,
      scene: activeScene,
      localSec,
      globalTimeSec: clampedTime,
      theme,
      bgImage: activeBg,
      bgVideo: activeVideo,
      isVedicBrand,
      audioPulse,
      hasTicker,
      styleVariant,
      ...customProps,
      skipCaptions: true,
      prevBlueprintShot,
    });
    ctx.restore();
  }

  const activeBpHud = activeScene.scene.customAnim?.blueprintShot;
  const hideShotHud = activeBpHud?.hideHud === true;
  const hideShotTitle = hideShotHud || activeBpHud?.hideTitle === true;

  // Persistent & User-Guided Brand Placement Engine (defaults to always_on across every shot unless explicitly hidden)
  const brandName = resolveEffectiveBrandText(brand);
  const ctaText = resolveEffectiveFooterText(brand);
  const placementMode: BrandPlacementMode = brand.placementMode || 'always_on';
  const totalScenesCount = Math.max(1, scenes.length);
  const isFirstShot = activeScene.index === 0;
  const isLastShot = activeScene.index >= totalScenesCount - 1;
  const isFinalCtaShot = activeScene.context === 'cta' || activeScene.scene.scene_type === 'cta_seal';
  const shotTextForCta = `${activeScene.cleanCaption || ''} ${activeScene.scene.narration || ''} ${activeScene.cleanKicker || ''}`;
  const isNaturalCtaMoment =
    isFinalCtaShot ||
    isLastShot ||
    /(subscribe|follow|comment|visit|website|link\s+in\s+bio|share|save\s+this|dm\s+us|सब्सक्राइब|फॉलो|विजिट|वेबसाइट|लिंक|जुड़ें|संपर्क|कमेंट\s*करें)/i.test(
      shotTextForCta,
    ) ||
    (brandName.length >= 3 &&
      shotTextForCta.toLowerCase().includes(brandName.toLowerCase()));

  // Parse custom shot indices when user selects Custom Shot Placement (e.g. "1, 4, last")
  const customShotSet = new Set<number>();
  if (placementMode === 'custom_shot_placement') {
    const rawCustom = (brand.customBrandShots || '').trim();
    if (!rawCustom) {
      customShotSet.add(0);
      customShotSet.add(totalScenesCount - 1);
    } else {
      for (const tok of rawCustom.toLowerCase().split(/[\s,;]+/)) {
        if (!tok) continue;
        if (tok === 'first' || tok === 'intro' || tok === 'start') {
          customShotSet.add(0);
        } else if (tok === 'last' || tok === 'end' || tok === 'outro' || tok === 'cta') {
          customShotSet.add(totalScenesCount - 1);
        } else {
          const parsedNum = Number.parseInt(tok.replace(/[^\d]/g, ''), 10);
          if (Number.isFinite(parsedNum) && parsedNum >= 1 && parsedNum <= totalScenesCount) {
            customShotSet.add(parsedNum - 1);
          }
        }
      }
    }
  }

  const resolvedBrandVis = resolveBrandPlacementVisibility({
    placementMode,
    sceneIndex: activeScene.index,
    totalScenesCount,
    localSec,
    sceneDurationSec: activeScene.durationSec,
    isFinalCtaShot,
    isNaturalCtaMoment,
    hasCtaText: Boolean(ctaText),
    customShotSet,
  });
  const showBrandIdentity = resolvedBrandVis.showBrandIdentity;
  const brandOverlayAlpha = resolvedBrandVis.brandOverlayAlpha;
  const renderAsSubtleCorner = resolvedBrandVis.renderAsSubtleCorner;
  const showWebsiteCtaPill = resolvedBrandVis.showWebsiteCtaPill;

  const normalizedCtaHost = ctaText
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/+$/g, '')
    .trim();
  const containsDuplicateFooterUrl = (candidate: string): boolean => {
    if (!normalizedCtaHost || normalizedCtaHost.length < 4) return false;
    const normCand = candidate
      .toLowerCase()
      .replace(/^https?:\/\//i, '')
      .replace(/^www\./i, '')
      .trim();
    return normCand.includes(normalizedCtaHost);
  };
  const effectiveTopBrandName =
    showWebsiteCtaPill && brandName && containsDuplicateFooterUrl(brandName)
      ? brandName
          .replace(/(?:https?:\/\/)?(?:www\.)?[a-z0-9\-]+\.[a-z]{2,}(?:\/\S*)?/gi, '')
          .replace(/^[\s|•–—:-]+|[\s|•–—:-]+$/g, '')
          .trim()
      : brandName;
  const brandBadgeCfg = activeBpHud?.brandBadge;
  const footerCfg = activeBpHud?.footerHandleConfig;
  const hideBrandBadgeExplicit =
    brandBadgeCfg?.show === false || brand.hideBrandBadge === true;
  const hideFooterHandleExplicit =
    footerCfg?.show === false || brand.hideBrandBadge === true;

  const hasValidBrandLogo = Boolean(logoImage && logoImage.naturalWidth > 0);
  const willRenderTopBrandPill =
    !hideShotHud &&
    !hideBrandBadgeExplicit &&
    showBrandIdentity &&
    brandOverlayAlpha >= 0.04 &&
    Boolean(effectiveTopBrandName || hasValidBrandLogo);

  const willRenderFooterCta =
    !hideShotHud &&
    !hideFooterHandleExplicit &&
    showWebsiteCtaPill &&
    Boolean(ctaText) &&
    brandOverlayAlpha >= 0.04;
  const willRenderBottomTicker =
    !hideShotHud &&
    !hideFooterHandleExplicit &&
    hasTicker &&
    !(showWebsiteCtaPill && tickerText && containsDuplicateFooterUrl(tickerText));
  const hasVisibleFooterHandle = willRenderBottomTicker || willRenderFooterCta;

  // Scan top-zone (`y <= 24%`) custom `backgroundShapes` headlines & pill backdrops once per frame
  // so Brand Pill, Shot Badge, and Shot Title dynamically clear them with ZERO overlap in 16:9 & 9:16!
  const normCompareStr = (s: string): string =>
    s
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u0900-\u097f]+/g, ' ')
      .trim();
  const topCanvasHeadlineBands: Array<{ topPx: number; botPx: number; normText: string }> = [];
  if (Array.isArray(activeBpHud?.backgroundShapes)) {
    for (const sh of activeBpHud.backgroundShapes) {
      if (!sh || typeof sh !== 'object') continue;
      const k = String(sh.kind ?? sh.type ?? (sh.text ? 'text' : '')).toLowerCase();
      const txt = typeof sh.text === 'string' ? sh.text.trim() : '';
      if ((k !== 'text' && k !== 'badge') || !txt) continue;
      const rawY = typeof sh.y === 'number' && Number.isFinite(sh.y) ? sh.y : null;
      if (rawY === null) continue;
      const normY = rawY > 1.5 ? rawY / 100 : rawY;
      if (normY > 0.24) continue;
      const fontNormH =
        typeof sh.fontSize === 'number' && Number.isFinite(sh.fontSize)
          ? Math.max(0.026, Math.min(0.095, sh.fontSize <= 10 ? sh.fontSize / 100 : sh.fontSize / 720))
          : 0.042;
      const rawHNorm =
        typeof sh.h === 'number' && Number.isFinite(sh.h)
          ? Math.abs(sh.h > 1.5 ? sh.h / 100 : sh.h)
          : 0;
      const bandHalfPx = Math.max(fontNormH * 0.72, rawHNorm * 0.55) * height;
      const centerPx = normY * height;
      topCanvasHeadlineBands.push({
        topPx: Math.max(4, centerPx - bandHalfPx),
        botPx: Math.min(height * 0.34, centerPx + bandHalfPx),
        normText: normCompareStr(txt),
      });
    }
  }
  const hasTopCanvasHeadline = topCanvasHeadlineBands.length > 0;
  const topHeadlineMinPx = hasTopCanvasHeadline
    ? Math.min(...topCanvasHeadlineBands.map((b) => b.topPx))
    : height;
  const topHeadlineMaxPx = hasTopCanvasHeadline
    ? Math.max(...topCanvasHeadlineBands.map((b) => b.botPx))
    : 0;
  const textsOverlapOrMatch = (a: string, b: string): boolean => {
    const na = normCompareStr(a);
    const nb = normCompareStr(b);
    if (!na || !nb) return false;
    if (na === nb) return true;
    const minLen = Math.min(na.length, nb.length);
    return minLen >= 4 && (na.includes(nb) || nb.includes(na));
  };
  const matchesTopCanvasHeadline = (candidate: string): boolean => {
    const nc = normCompareStr(candidate);
    if (!nc) return false;
    return topCanvasHeadlineBands.some(
      (b) =>
        b.normText &&
        (b.normText === nc ||
          (Math.min(b.normText.length, nc.length) >= 4 &&
            (b.normText.includes(nc) || nc.includes(b.normText)))),
    );
  };

  // Resolve Shot Badge / Series Kicker Pill text (skip empty, placeholder "Shot N", or duplicate/substring of brand/URL/headline/callout)
  const blueprintBadgeRaw = (activeBpHud?.badge || '').trim();
  const cleanBlueprintBadge =
    blueprintBadgeRaw && !/^(?:shot|scene)\s*\d+$/i.test(blueprintBadgeRaw) ? blueprintBadgeRaw : '';
  const rawSeriesKickerText = activeHasBlueprintShot
    ? cleanBlueprintBadge
    : cleanBlueprintBadge ||
      (rich2dSceneEngineEnabled ? extractOptionalSeriesKicker(activeScene.cleanKicker) : '');
  const bpHighlightCalloutRaw = (activeBpHud?.highlightCallout || '').trim();
  const seriesKickerText =
    !hideShotHud &&
    rawSeriesKickerText &&
    !(showWebsiteCtaPill && containsDuplicateFooterUrl(rawSeriesKickerText)) &&
    !(willRenderTopBrandPill && effectiveTopBrandName && textsOverlapOrMatch(rawSeriesKickerText, effectiveTopBrandName)) &&
    !(showBrandIdentity && brandName && textsOverlapOrMatch(rawSeriesKickerText, brandName)) &&
    !matchesTopCanvasHeadline(rawSeriesKickerText)
      ? rawSeriesKickerText
      : '';

  // Resolve Shot Title text (skip empty, hideTitle, placeholder "Shot N", or duplicate/substring of badge/brand/URL/headline)
  const rawBpShotTitleClean = (activeBpHud?.title || '').trim();
  const nonPlaceholderBpTitle =
    rawBpShotTitleClean && !/^(?:shot|scene)\s*\d+$/i.test(rawBpShotTitleClean) ? rawBpShotTitleClean : '';
  const bpShotTitleClean =
    nonPlaceholderBpTitle &&
    !(showWebsiteCtaPill && containsDuplicateFooterUrl(nonPlaceholderBpTitle)) &&
    !(willRenderTopBrandPill && effectiveTopBrandName && textsOverlapOrMatch(nonPlaceholderBpTitle, effectiveTopBrandName)) &&
    !(showBrandIdentity && brandName && textsOverlapOrMatch(nonPlaceholderBpTitle, brandName)) &&
    !(seriesKickerText && textsOverlapOrMatch(nonPlaceholderBpTitle, seriesKickerText)) &&
    !matchesTopCanvasHeadline(nonPlaceholderBpTitle)
      ? nonPlaceholderBpTitle
      : '';
  const isShot1WithBlueprintTitle =
    activeScene.index === 0 &&
    Boolean(bpShotTitleClean) &&
    !textsOverlapOrMatch(bpShotTitleClean, seriesKickerText);
  const showBlueprintTopTitle =
    isShot1WithBlueprintTitle ||
    (!isHookBannerActive &&
      Boolean(bpShotTitleClean) &&
      !textsOverlapOrMatch(bpShotTitleClean, seriesKickerText));
  const useConsistentBpTitle = isShot1WithBlueprintTitle || (!isHookBannerActive && showBlueprintTopTitle);
  const candidateTitleText = useConsistentBpTitle
    ? bpShotTitleClean
    : isHookBannerActive &&
        !matchesTopCanvasHeadline(shot1CoverTitle) &&
        !(seriesKickerText && textsOverlapOrMatch(shot1CoverTitle, seriesKickerText)) &&
        !(bpHighlightCalloutRaw && textsOverlapOrMatch(shot1CoverTitle, bpHighlightCalloutRaw)) &&
        !(willRenderTopBrandPill && effectiveTopBrandName && textsOverlapOrMatch(shot1CoverTitle, effectiveTopBrandName))
      ? shot1CoverTitle
      : '';
  const activeTransDurationSec =
    prevScene && !isHardCut && (explicitBpTransition === 'zoom_through' || explicitBpTransition === 'smooth_fade' || explicitBpTransition === 'blur_dissolve')
      ? effectiveTransitionSec
      : 0;
  const titleEnterT = isShot1WithBlueprintTitle
    ? 1
    : isHookBannerActive
      ? clampedTime < 0.06
        ? 1
        : clamp01(clampedTime / 0.28)
      : activeTransDurationSec > 0
        ? clamp01((localSec / activeTransDurationSec - 0.28) / 0.32)
        : clamp01(localSec / 0.26);
  const titleExitAlpha = useConsistentBpTitle
    ? 1
    : isHookBannerActive
      ? clampedTime <= 2.15
        ? 1
        : clamp01(1 - (clampedTime - 2.15) / 0.31)
      : 1;
  const titleCoverAlpha = Math.min(titleEnterT, titleExitAlpha);
  const willRenderShotTitle =
    !hideShotTitle &&
    (isShot1WithBlueprintTitle || isHookBannerActive || showBlueprintTopTitle) &&
    Boolean(candidateTitleText) &&
    titleCoverAlpha >= 0.06;

  // UNIVERSAL MEASURED TOP HUD STACK SOLVER (9:16, 4:5, 1:1, 16:9 dynamic spacing — ZERO overlap!)
  const topStackGapPx = Math.max(8, Math.round(minDim * frameSafeLayout.topHudGapRatio));
  const topMarginPx = Math.max(12, Math.round(height * frameSafeLayout.topHudMarginRatio));
  let topCursorY = topMarginPx;

  const baseBrandFontSize = Math.round(
    isSquare
      ? minDim * 0.03
      : frameSafeLayout.isFourByFive
        ? width * 0.027
        : isPortrait
          ? width * 0.029
          : height * 0.030,
  );
  const brandFontSize = renderAsSubtleCorner
    ? Math.max(14, Math.round(baseBrandFontSize * 0.76))
    : baseBrandFontSize;
  const brandPadY = Math.round(brandFontSize * (renderAsSubtleCorner ? 0.26 : 0.32));
  const brandIndicMetrics = computeIndicVerticalMetrics(effectiveTopBrandName, brandFontSize, {
    basePadY: brandPadY,
    basePillHeightMult: 1.55,
  });
  const brandLogoDiam = hasValidBrandLogo ? Math.round(brandFontSize * 1.48) : 0;
  const brandEstPillH = Math.max(brandIndicMetrics.pillMinHeight, brandLogoDiam + 10) + brandIndicMetrics.padY * 2;
  let brandCenterY = Math.round(topMarginPx + brandEstPillH * 0.5);
  if (willRenderTopBrandPill) {
    const brandBottomGapPx = Math.max(14, Math.round(topStackGapPx * 1.45));
    if (typeof brandBadgeCfg?.y === 'number' && Number.isFinite(brandBadgeCfg.y)) {
      const normY = Math.abs(brandBadgeCfg.y) > 1.5 ? brandBadgeCfg.y / 100 : brandBadgeCfg.y;
      brandCenterY = Math.round(
        Math.max(brandEstPillH * 0.5 + 8, Math.min(height * 0.35, normY * height)),
      );
      if (!renderAsSubtleCorner) {
        topCursorY = Math.max(topCursorY, Math.round(brandCenterY + brandEstPillH * 0.5 + brandBottomGapPx));
      }
    } else {
      brandCenterY = Math.round(topCursorY + brandEstPillH * 0.5);
      if (!renderAsSubtleCorner) {
        topCursorY = Math.round(brandCenterY + brandEstPillH * 0.5 + brandBottomGapPx);
      }
    }
  }

  const baseKickerFontSize = Math.round(
    isSquare ? minDim * 0.022 : isPortrait ? width * 0.023 : height * 0.023,
  );
  const kickerFontSize = hasTopCanvasHeadline
    ? Math.max(12, Math.round(baseKickerFontSize * 0.86))
    : baseKickerFontSize;
  const kickerPadY = Math.round(kickerFontSize * (hasTopCanvasHeadline ? 0.22 : 0.26));
  const kickerIndicMetrics = computeIndicVerticalMetrics(seriesKickerText, kickerFontSize, {
    basePadY: kickerPadY,
    basePillHeightMult: 1.55,
  });
  const kickerEstPillH = kickerIndicMetrics.pillMinHeight + kickerIndicMetrics.padY * 2;
  let kickerCenterY = Math.round(topCursorY + kickerEstPillH * 0.5);
  if (seriesKickerText) {
    const kickerHalfH = kickerEstPillH * 0.5;
    if (hasTopCanvasHeadline) {
      const collidesHeadline =
        kickerCenterY + kickerHalfH + 6 >= topHeadlineMinPx &&
        kickerCenterY - kickerHalfH - 6 <= topHeadlineMaxPx;
      if (collidesHeadline) {
        const aboveCand = Math.max(topCursorY + kickerHalfH, topHeadlineMinPx - kickerHalfH - 8);
        if (aboveCand - kickerHalfH >= topCursorY - 2 && aboveCand + kickerHalfH + 6 <= topHeadlineMinPx) {
          kickerCenterY = Math.round(aboveCand);
        } else {
          kickerCenterY = Math.round(Math.min(height * 0.28, topHeadlineMaxPx + kickerHalfH + 10));
        }
      }
    }
    topCursorY = Math.round(kickerCenterY + kickerHalfH + topStackGapPx);
  }

  const titleMaxW = Math.round(isPortrait ? width * 0.86 : width * 0.70);
  let titleFontPx = Math.round(
    isShot1WithBlueprintTitle || isHookBannerActive
      ? isPortrait
        ? width * 0.041
        : height * 0.042
      : isPortrait
        ? width * 0.036
        : height * 0.037,
  );
  if (hasTopCanvasHeadline) {
    titleFontPx = Math.max(16, Math.round(titleFontPx * 0.88));
  }
  const titleHasIndic = hasIndicScript(candidateTitleText);
  let wrappedTitleLines: string[] = [];
  let titleLineH = Math.round(titleFontPx * (titleHasIndic ? 1.42 : 1.18));
  let titleBlockH = titleLineH;
  let titleCenterY = Math.round(topCursorY + titleBlockH * 0.5);
  if (willRenderShotTitle) {
    ctx.save();
    ctx.font = `800 ${titleFontPx}px ${STUDIO_FONT_FAMILY}`;
    wrappedTitleLines = wrapPosterLines(ctx, candidateTitleText, titleMaxW, 2);
    if (wrappedTitleLines.length === 0) wrappedTitleLines = [candidateTitleText];
    if (wrappedTitleLines.length >= 2) {
      titleFontPx = Math.max(16, Math.round(titleFontPx * 0.88));
      ctx.font = `800 ${titleFontPx}px ${STUDIO_FONT_FAMILY}`;
      wrappedTitleLines = wrapPosterLines(ctx, candidateTitleText, titleMaxW, 2);
    }
    ctx.restore();
    titleLineH = Math.round(titleFontPx * (titleHasIndic ? 1.42 : 1.18));
    titleBlockH = wrappedTitleLines.length * titleLineH + (titleHasIndic ? 12 : 6);
    const titleHalfH = titleBlockH * 0.5;
    titleCenterY = Math.round(topCursorY + titleHalfH);
    if (hasTopCanvasHeadline) {
      const collidesHeadline =
        titleCenterY + titleHalfH + 6 >= topHeadlineMinPx &&
        titleCenterY - titleHalfH - 6 <= topHeadlineMaxPx;
      if (collidesHeadline) {
        const aboveCand = Math.max(topCursorY + titleHalfH, topHeadlineMinPx - titleHalfH - 8);
        if (aboveCand - titleHalfH >= topCursorY - 2 && aboveCand + titleHalfH + 6 <= topHeadlineMinPx) {
          titleCenterY = Math.round(aboveCand);
        } else {
          titleCenterY = Math.round(Math.min(height * 0.30, topHeadlineMaxPx + titleHalfH + 10));
        }
      }
    }
    topCursorY = Math.round(titleCenterY + titleHalfH + topStackGapPx);
  }

  const measuredHudTopBottomY =
    willRenderTopBrandPill || Boolean(seriesKickerText) || willRenderShotTitle
      ? Math.max(topCursorY, hasTopCanvasHeadline ? topHeadlineMaxPx + 8 : 0)
      : hasTopCanvasHeadline
        ? topHeadlineMaxPx + 8
        : 0;

  // Measure exact bottom footer reservation (CTA pill + bottom ticker) so bottom captions NEVER overlap them!
  const tickerHasIndicReserve = hasIndicScript(tickerText);
  const tickerBandH = willRenderBottomTicker ? Math.round(minDim * (tickerHasIndicReserve ? 0.060 : 0.052)) : 0;
  const ctaFontSize = Math.round(isSquare ? minDim * 0.025 : isPortrait ? width * 0.025 : height * 0.026);
  const ctaPadY = Math.round(ctaFontSize * 0.28);
  const ctaIndicMetrics = computeIndicVerticalMetrics(ctaText, ctaFontSize, {
    basePadY: ctaPadY,
    basePillHeightMult: 1.55,
  });
  const ctaEstPillH = ctaIndicMetrics.pillMinHeight + ctaIndicMetrics.padY * 2;
  const baseCtaY = height * frameSafeLayout.footerCtaYNorm;
  const bottomEdgePad = Math.max(10, Math.round(height * 0.014));
  const maxSafeFooterCenterY = willRenderBottomTicker
    ? height - tickerBandH - ctaEstPillH * 0.5 - 8
    : height - ctaEstPillH * 0.5 - bottomEdgePad;
  // Lock footer handle/CTA strictly inside the bottom safe-zone (>= 88.5% height) so it can never float mid-canvas.
  const minSafeFooterCenterY = Math.min(
    maxSafeFooterCenterY,
    Math.round(height * 0.885 + ctaEstPillH * 0.5),
  );
  const explicitFooterY =
    typeof footerCfg?.y === 'number' && Number.isFinite(footerCfg.y)
      ? Math.max(
          minSafeFooterCenterY,
          Math.min(
            maxSafeFooterCenterY,
            (Math.abs(footerCfg.y) > 1.5 ? footerCfg.y / 100 : footerCfg.y) * height,
          ),
        )
      : null;
  const ctaCenterY =
    explicitFooterY !== null
      ? explicitFooterY
      : Math.max(minSafeFooterCenterY, Math.min(maxSafeFooterCenterY, baseCtaY));
  const measuredBottomFooterTopY = willRenderFooterCta
    ? Math.round(ctaCenterY - ctaEstPillH * 0.5)
    : willRenderBottomTicker
      ? Math.round(height - tickerBandH)
      : 0;

  // Persistent Untransformed Screen-Space Caption HUD Layer:
  // Drawn ONCE per frame strictly for `activeScene` (localSec >= 0) — NEVER affected by camera pan/zoom/slide
  // transitions and NEVER showing lingering previous-shot captions across any transition type!
  {
    const activeSceneProgress = clamp01(localSec / Math.max(0.1, activeScene.durationSec));
    const isShortFastShot = activeScene.durationSec < 1.35;
    const captionEnterT =
      !prevScene || explicitBpTransition === 'cut' || isShortFastShot
        ? 1
        : easeOutCubic(clamp01(localSec / 0.08));
    const captionLiftY = (1 - captionEnterT) * 6;
    ctx.save();
    ctx.globalAlpha = Math.max(0.01, captionEnterT);
    if (captionLiftY > 0.1) {
      ctx.translate(0, captionLiftY);
    }

    drawKineticKaraokeCaptions(
      ctx,
      activeScene,
      activeSceneProgress,
      activeStyle,
      width,
      height,
      frameSafeLayout.isPortrait,
      isHookBannerActive ? shot1CoverTitle : '',
      Boolean(activeScene.index === 0 && clampedTime < 2.5 && isHookBannerActive && shot1CoverTitle),
      audioPulse,
      rich2dSceneEngineEnabled,
      hasVisibleFooterHandle,
      measuredHudTopBottomY,
      measuredBottomFooterTopY,
      brand.hideCaptions === true,
      {
        design: brand.captionPillDesign,
        scale: brand.captionScale,
        position: brand.captionPosition,
        yOffsetPercent: brand.captionYOffsetPercent,
      },
    );
    ctx.restore();
  }

  // Persistent HUD Layer: Viral Reels subtle thin golden progress line along the bottom edge (suppressed when hideHud: true)
  if (!hideShotHud) {
    const bottomBarH = Math.max(4, Math.round(height * 0.0038));
    const progressRatio = clamp01(clampedTime / Math.max(0.1, totalDurationSec));
    ctx.save();
    ctx.fillStyle = activeStyle.isDark ? 'rgba(255,255,255,0.12)' : 'rgba(28,25,23,0.12)';
    ctx.fillRect(0, height - bottomBarH, width, bottomBarH);
    const goldLineGrad = ctx.createLinearGradient(0, 0, width, 0);
    goldLineGrad.addColorStop(0, '#D97706');
    goldLineGrad.addColorStop(0.55, '#FDE68A');
    goldLineGrad.addColorStop(1, '#FBBF24');
    ctx.shadowColor = 'rgba(251, 191, 36, 0.65)';
    ctx.shadowBlur = 4;
    ctx.fillStyle = goldLineGrad;
    const fillW = width * progressRatio;
    ctx.fillRect(0, height - bottomBarH, fillW, bottomBarH);
    if (fillW > 8) {
      ctx.fillStyle = '#FEF9C3';
      ctx.fillRect(Math.max(0, fillW - 6), height - bottomBarH - 0.5, 6, bottomBarH + 1);
    }
    ctx.restore();
  }

  // Auto-position brand away from active 2.5D props/characters (never overlaps subjects or captions)
  const activeBpForBrand = activeScene.scene.customAnim?.blueprintShot;
  const hasTopLeftOccupied = Boolean(
    activeBpForBrand?.props?.some((p) => p.position === 'top_left') ||
      activeBpForBrand?.focusTarget === 'left',
  );
  const hasTopRightOccupied = Boolean(
    activeBpForBrand?.props?.some((p) => p.position === 'top_right') ||
      activeBpForBrand?.focusTarget === 'right',
  );

  if (willRenderTopBrandPill) {
    const brandCenterX =
      typeof brandBadgeCfg?.x === 'number' && Number.isFinite(brandBadgeCfg.x)
        ? Math.max(
            width * 0.08,
            Math.min(
              width * 0.92,
              (Math.abs(brandBadgeCfg.x) > 1.5 ? brandBadgeCfg.x / 100 : brandBadgeCfg.x) * width,
            ),
          )
        : renderAsSubtleCorner
          ? hasTopRightOccupied && !hasTopLeftOccupied
            ? width * 0.24
            : width * 0.76
          : width / 2;

    const brandPadX = Math.round(brandFontSize * (renderAsSubtleCorner ? 0.72 : 0.96));
    ctx.save();
    ctx.globalAlpha = brandOverlayAlpha;
    drawPill(ctx, {
      text: effectiveTopBrandName,
      centerX: brandCenterX,
      centerY: brandCenterY,
      font: `700 ${brandFontSize}px ${STUDIO_FONT_FAMILY}`,
      textColor: activeStyle.pillText,
      bgColor: activeStyle.pillBg,
      borderColor: activeStyle.pillBorder,
      borderWidth: renderAsSubtleCorner ? 1.4 : 2.1,
      padX: brandPadX,
      padY: brandPadY,
      maxWidth: renderAsSubtleCorner ? width * 0.44 : width * 0.86,
      logoImg: hasValidBrandLogo ? logoImage : null,
      shadowColor: activeStyle.isDark ? 'rgba(0,0,0,0.42)' : 'rgba(28,25,23,0.14)',
      frameWidth: width,
      frameHeight: height,
    });
    ctx.restore();
  }

  if (seriesKickerText) {
    drawPill(ctx, {
      text: seriesKickerText,
      centerX: width / 2,
      centerY: kickerCenterY,
      font: `700 ${kickerFontSize}px ${STUDIO_FONT_FAMILY}`,
      textColor: activeStyle.isDark ? '#FEF3C7' : activeStyle.pillText,
      bgColor: activeStyle.isDark ? 'rgba(15, 23, 42, 0.80)' : 'rgba(255, 251, 235, 0.92)',
      borderColor: activeStyle.accent,
      borderWidth: hasTopCanvasHeadline ? 1.35 : 1.6,
      padX: Math.round(kickerFontSize * (hasTopCanvasHeadline ? 0.78 : 0.90)),
      padY: kickerPadY,
      maxWidth: width * (hasTopCanvasHeadline ? 0.68 : 0.80),
      shadowColor: activeStyle.isDark ? 'rgba(0,0,0,0.38)' : 'rgba(28,25,23,0.12)',
      frameWidth: width,
      frameHeight: height,
    });
  }

  // Periodic Lower-Third Handle Overlay: strictly suppressed whenever the bottom Website CTA pill is shown
  // so closing CTA shots display AT MOST one top brand badge and one clean bottom URL pill (never 2x/3x URL!).
  const allowLowerThirdForMode =
    !hideBrandBadgeExplicit &&
    Boolean(brandName) &&
    !hideFooterHandleExplicit &&
    !showWebsiteCtaPill &&
    !isLastShot &&
    !isFinalCtaShot &&
    (placementMode === 'subtle_corner_watermark' ||
      (placementMode === 'custom_shot_placement' && customShotSet.has(activeScene.index)));
  if (!hideShotHud && enableLowerThird && allowLowerThirdForMode) {
    const activeBp = activeScene.scene.customAnim?.blueprintShot;
    const isActiveBlueprint2d = Boolean(activeBp && Object.keys(activeBp).length > 0);
    drawPeriodicLowerThird({
      ctx,
      width,
      height,
      timeSec: clampedTime,
      brand,
      style: activeStyle,
      hasTicker,
      isBlueprint2d: isActiveBlueprint2d,
      hasBlueprintCharacters: Boolean(activeBp?.characters && activeBp.characters.length > 0),
    });
  }

  // Dynamic Bottom Website / CTA Pill strictly inside Footer Safe Zone (below Caption Bar, above Ticker)
  if (willRenderFooterCta) {
    const ctaCenterX =
      typeof footerCfg?.x === 'number' && Number.isFinite(footerCfg.x)
        ? Math.max(
            width * 0.08,
            Math.min(
              width * 0.92,
              (Math.abs(footerCfg.x) > 1.5 ? footerCfg.x / 100 : footerCfg.x) * width,
            ),
          )
        : width / 2;
    ctx.save();
    ctx.globalAlpha = brandOverlayAlpha;
    drawPill(ctx, {
      text: ctaText,
      centerX: ctaCenterX,
      centerY: ctaCenterY,
      font: `700 ${ctaFontSize}px ${STUDIO_FONT_FAMILY}`,
      textColor: activeStyle.pillText,
      bgColor: activeStyle.pillBg,
      borderColor: activeStyle.pillBorder,
      borderWidth: 2.0,
      padX: Math.round(ctaFontSize * 1.02),
      padY: ctaPadY,
      maxWidth: width * 0.88,
      shadowColor: activeStyle.isDark ? 'rgba(0,0,0,0.45)' : 'rgba(28,25,23,0.14)',
      frameWidth: width,
      frameHeight: height,
    });
    ctx.restore();
  }

  // Shot Title / Opening Hook Title (dynamically stacked below active Brand/Badge, zero collision with top canvas headlines!)
  if (willRenderShotTitle && wrappedTitleLines.length > 0) {
    ctx.save();
    ctx.globalAlpha = titleCoverAlpha;
    const slideOffsetY = (1 - easeInOutCubic(titleEnterT)) * -8;
    const drawTitleCenterY = Math.round(titleCenterY + slideOffsetY);

    ctx.font = `800 ${titleFontPx}px ${STUDIO_FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(5, Math.round(titleFontPx * 0.15));
    ctx.strokeStyle = 'rgba(4, 7, 16, 0.84)';

    const firstLineY = drawTitleCenterY - ((wrappedTitleLines.length - 1) * titleLineH) * 0.5;
    let maxMeasuredTitleW = 0;
    for (let li = 0; li < wrappedTitleLines.length; li++) {
      const ln = wrappedTitleLines[li];
      const ly = Math.round(firstLineY + li * titleLineH);
      maxMeasuredTitleW = Math.max(maxMeasuredTitleW, ctx.measureText(ln).width);
      ctx.strokeText(ln, width / 2, ly, titleMaxW);
    }

    if (titleCoverAlpha >= 0.85) {
      ctx.shadowColor = 'rgba(245, 158, 11, 0.38)';
      ctx.shadowBlur = 4;
    } else {
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
    }
    ctx.fillStyle = '#FEF08A';
    for (let li = 0; li < wrappedTitleLines.length; li++) {
      const ln = wrappedTitleLines[li];
      const ly = Math.round(firstLineY + li * titleLineH);
      ctx.fillText(ln, width / 2, ly, titleMaxW);
    }

    // Subtle floating golden accent underline sweep strictly below final wrapped title line
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    const sweepRatio =
      isShot1WithBlueprintTitle || isHookBannerActive
        ? clamp01(clampedTime / 0.8)
        : clamp01(localSec / 0.65);
    const underlineW = Math.round(
      Math.min(titleMaxW * 0.56, Math.max(110, maxMeasuredTitleW * 0.68)) *
        ((isShot1WithBlueprintTitle || isHookBannerActive) && clampedTime < 0.06 ? 0.72 : sweepRatio),
    );
    if (underlineW > 12) {
      const lastLineY = firstLineY + (wrappedTitleLines.length - 1) * titleLineH;
      const lineGrad = ctx.createLinearGradient(
        width / 2 - underlineW / 2,
        0,
        width / 2 + underlineW / 2,
        0,
      );
      lineGrad.addColorStop(0, 'rgba(251, 191, 36, 0)');
      lineGrad.addColorStop(0.5, 'rgba(253, 230, 138, 0.82)');
      lineGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = lineGrad;
      ctx.fillRect(
        Math.round(width / 2 - underlineW / 2),
        Math.round(lastLineY + titleFontPx * 0.62),
        underlineW,
        Math.max(2, Math.round(minDim * 0.0028)),
      );
    }
    ctx.restore();
  }

  // Optional Bottom Scrolling Info / Mantra Ticker Bar (suppressed when hideHud or closing CTA URL pill already shows the URL)
  if (willRenderBottomTicker) {
    drawScrollingTickerBar({
      ctx,
      width,
      height,
      tickerText,
      timeSec: clampedTime,
      style: activeStyle,
    });
  }

  void activeIdx;
}

/**
 * Pure brand-overlay visibility solver for every BrandPlacementMode (`always_on` default).
 * Under `always_on`, both top Brand Badge (`showBrandIdentity`) and bottom Footer Handle
 * (`showWebsiteCtaPill`) remain persistently visible across EVERY shot (first, middle, and last).
 */
export function resolveBrandPlacementVisibility(params: {
  placementMode?: BrandPlacementMode;
  sceneIndex: number;
  totalScenesCount: number;
  localSec: number;
  sceneDurationSec: number;
  isFinalCtaShot?: boolean;
  isNaturalCtaMoment?: boolean;
  hasCtaText: boolean;
  customShotSet?: Set<number>;
}): {
  showBrandIdentity: boolean;
  brandOverlayAlpha: number;
  renderAsSubtleCorner: boolean;
  showWebsiteCtaPill: boolean;
} {
  const mode: BrandPlacementMode = params.placementMode || 'always_on';
  const total = Math.max(1, params.totalScenesCount);
  const isFirstShot = params.sceneIndex === 0;
  const isLastShot = params.sceneIndex >= total - 1;
  const isFinalCtaShot = Boolean(params.isFinalCtaShot);
  const isNaturalCtaMoment = Boolean(params.isNaturalCtaMoment);

  let showBrandIdentity = false;
  let brandOverlayAlpha = 1;
  let renderAsSubtleCorner = false;
  let showWebsiteCtaPill = false;

  const shotFadeIn = easeOutCubic(clamp01(params.localSec / 0.28));
  const shotFadeOut = easeOutCubic(
    clamp01((params.sceneDurationSec - params.localSec) / 0.25),
  );

  if (mode === 'always_on') {
    showBrandIdentity = true;
    brandOverlayAlpha = 1;
    renderAsSubtleCorner = false;
    showWebsiteCtaPill = params.hasCtaText;
  } else if (mode === 'smart_script_aware') {
    if (isFirstShot) {
      const introWindowSec = Math.min(3.2, params.sceneDurationSec);
      if (params.localSec <= introWindowSec) {
        const introExit =
          params.localSec > introWindowSec - 0.35
            ? clamp01((introWindowSec - params.localSec) / 0.35)
            : 1;
        showBrandIdentity = true;
        brandOverlayAlpha = Math.min(shotFadeIn, introExit);
      }
    }
    if (isNaturalCtaMoment) {
      showBrandIdentity = true;
      brandOverlayAlpha = Math.min(shotFadeIn, isLastShot ? 1 : shotFadeOut);
      showWebsiteCtaPill = params.hasCtaText;
    }
  } else if (mode === 'opening_and_end_card') {
    if (isFirstShot || isLastShot || isFinalCtaShot) {
      showBrandIdentity = true;
      brandOverlayAlpha = Math.min(shotFadeIn, isLastShot ? 1 : shotFadeOut);
    }
    if (isLastShot || isFinalCtaShot) {
      showWebsiteCtaPill = params.hasCtaText;
    }
  } else if (mode === 'end_card_only') {
    if (isLastShot || isFinalCtaShot) {
      showBrandIdentity = true;
      brandOverlayAlpha = shotFadeIn;
      showWebsiteCtaPill = params.hasCtaText;
    }
  } else if (mode === 'subtle_corner_watermark') {
    showBrandIdentity = true;
    renderAsSubtleCorner = !isLastShot && !isFinalCtaShot;
    brandOverlayAlpha = renderAsSubtleCorner ? 0.62 : shotFadeIn;
    showWebsiteCtaPill = Boolean(params.hasCtaText && (isLastShot || isFinalCtaShot));
  } else if (mode === 'custom_shot_placement') {
    if (params.customShotSet?.has(params.sceneIndex)) {
      showBrandIdentity = true;
      brandOverlayAlpha = Math.min(shotFadeIn, isLastShot ? 1 : shotFadeOut);
      showWebsiteCtaPill = params.hasCtaText;
    }
  }

  return {
    showBrandIdentity,
    brandOverlayAlpha,
    renderAsSubtleCorner,
    showWebsiteCtaPill,
  };
}

// ---------- Upgrade 9: High-Contrast Cover Thumbnail (1080x1920 / 1920x1080 / 1080x1080 PNG) ----------

function wrapPosterLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth || !current) {
      current = test;
    } else {
      lines.push(current);
      current = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

export function drawHighContrastCoverThumbnail(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  hookTitle: string;
  subtitleKicker: string;
  firstScene: CompiledTimelineScene;
  theme: BrowserMotionThemeId;
  brand: CreatorBrandProfile;
  logoImage: HTMLImageElement | null;
  coverBgImage: HTMLImageElement | null;
  styleVariant?: VideoStyleVariant;
}): void {
  const {
    ctx,
    width,
    height,
    hookTitle,
    subtitleKicker,
    firstScene,
    theme,
    brand,
    logoImage,
    coverBgImage,
    styleVariant,
  } = params;
  const isSquare = Math.abs(width - height) < 40;
  const isPortrait = height > width * 1.1;
  const isStacked = isPortrait || isSquare;
  const minDim = Math.min(width, height);
  const hasAiImage = Boolean(coverBgImage && coverBgImage.naturalWidth > 0);
  const style = getThemeStyle(theme, firstScene.context, hasAiImage, styleVariant);
  const isVedicCtx =
    brand.visualPreset === 'vedic_astrology' ||
    firstScene.context === 'vedic_kundali' ||
    firstScene.context === 'vedic_vivah' ||
    firstScene.context === 'vedic_upay' ||
    firstScene.context === 'vedic_wealth' ||
    firstScene.context === 'vedic_graha' ||
    firstScene.context === 'vedic_yantra';

  draw25DImageAndAtmosphere(
    ctx,
    theme,
    style,
    width,
    height,
    2.4,
    0.45,
    'zoom_in',
    coverBgImage,
    isVedicCtx,
    0.35,
  );

  const vig = ctx.createRadialGradient(
    width / 2,
    height * 0.42,
    width * 0.12,
    width / 2,
    height * 0.5,
    Math.max(width, height) * 0.72,
  );
  vig.addColorStop(0, 'transparent');
  vig.addColorStop(1, style.isDark || hasAiImage ? 'rgba(0,0,0,0.68)' : 'rgba(28,25,23,0.22)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  const brandName = resolveEffectiveBrandText(brand);
  const hasCoverLogo = brand.hideBrandBadge !== true && Boolean(logoImage && logoImage.naturalWidth > 0);
  if (brandName || hasCoverLogo) {
    const brandFontSize = Math.round(isSquare ? minDim * 0.038 : isPortrait ? width * 0.037 : height * 0.042);
    drawPill(ctx, {
      text: brandName,
      centerX: width / 2,
      centerY: isSquare ? height * 0.095 : isPortrait ? height * 0.09 : height * 0.11,
      font: `800 ${brandFontSize}px ${STUDIO_FONT_FAMILY}`,
      textColor: style.pillText,
      bgColor: style.pillBg,
      borderColor: style.accent,
      borderWidth: 3,
      padX: Math.round(brandFontSize * 1.05),
      padY: Math.round(brandFontSize * 0.42),
      maxWidth: width * 0.86,
      logoImg: hasCoverLogo ? logoImage : null,
      shadowColor: 'rgba(0,0,0,0.45)',
      frameWidth: width,
      frameHeight: height,
    });
  }

  const artY = isSquare ? height * 0.35 : isPortrait ? height * 0.36 : height * 0.44;
  const artSize = Math.round(isSquare ? minDim * 0.35 : isPortrait ? width * 0.46 : height * 0.42);
  drawContextVectorArt(
    ctx,
    firstScene.context,
    firstScene.scene.houses || [],
    theme,
    style,
    isStacked ? width / 2 : width * 0.28,
    artY,
    artSize,
    1.2,
    2.4,
    hasAiImage,
    isVedicCtx,
    0.35,
  );

  const textCenterX = isStacked ? width / 2 : width * 0.67;
  const textMaxW = isStacked ? width * 0.86 : width * 0.5;
  const kickerY = isSquare ? height * 0.585 : isPortrait ? height * 0.61 : height * 0.31;
  const kickerSize = Math.round(isSquare ? minDim * 0.03 : isPortrait ? width * 0.032 : height * 0.032);

  drawPill(ctx, {
    text: subtitleKicker || firstScene.cleanKicker || 'SPECIAL GUIDE',
    centerX: textCenterX,
    centerY: kickerY,
    font: `800 ${kickerSize}px ${STUDIO_FONT_FAMILY}`,
    textColor: style.isDark || hasAiImage ? '#040812' : '#FFFFFF',
    bgColor: style.accent,
    padX: Math.round(kickerSize * 0.9),
    padY: Math.round(kickerSize * 0.3),
    maxWidth: textMaxW,
    frameWidth: width,
    frameHeight: height,
  });

  const titleSize = Math.round(isSquare ? minDim * 0.068 : isPortrait ? width * 0.078 : height * 0.072);
  ctx.save();
  ctx.font = `800 ${titleSize}px ${STUDIO_FONT_FAMILY}`;
  const cleanHook = (hookTitle || firstScene.cleanCaption || brandName).trim();
  const lines = wrapPosterLines(ctx, cleanHook, textMaxW, 3);
  const coverIndic = computeIndicVerticalMetrics(cleanHook, titleSize, { baseLineHeightMult: 1.28 });
  const lineH = coverIndic.lineHeight;
  const startY =
    (isSquare ? height * 0.72 : isPortrait ? height * 0.72 : height * 0.5) -
    ((lines.length - 1) * lineH) / 2;

  lines.forEach((line, idx) => {
    const ly = startY + idx * lineH;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(8, Math.round(titleSize * 0.16));
    ctx.strokeStyle =
      style.isDark || hasAiImage ? 'rgba(4, 7, 16, 0.92)' : 'rgba(255, 252, 245, 0.92)';
    ctx.strokeText(line, textCenterX, ly, textMaxW);

    ctx.shadowColor = style.isDark || hasAiImage ? withAlpha(style.accent, 0x66 / 255) : 'rgba(28, 25, 23, 0.18)';
    ctx.shadowBlur = 6;
    ctx.fillStyle = idx === 0 && (style.isDark || hasAiImage) ? '#FEF08A' : style.ink;
    ctx.fillText(line, textCenterX, ly, textMaxW);
  });
  ctx.restore();

  const ctaText = resolveEffectiveFooterText(brand);
  if (ctaText) {
    const ctaFontSize = Math.round(isSquare ? minDim * 0.033 : isPortrait ? width * 0.034 : height * 0.036);
    drawPill(ctx, {
      text: ctaText,
      centerX: width / 2,
      centerY: isStacked ? height * 0.915 : height * 0.905,
      font: `800 ${ctaFontSize}px ${STUDIO_FONT_FAMILY}`,
      textColor: style.pillText,
      bgColor: style.pillBg,
      borderColor: style.accent,
      borderWidth: 2.5,
      padX: Math.round(ctaFontSize * 1.15),
      padY: Math.round(ctaFontSize * 0.4),
      maxWidth: width * 0.9,
      frameWidth: width,
      frameHeight: height,
    });
  }
}
