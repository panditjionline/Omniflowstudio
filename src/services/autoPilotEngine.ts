/**
 * OmniFlow — 100% Script-Driven Zero-Touch Auto-Pilot Engine
 *
 * Analyzes any pasted, typed, or AI-generated script (language, domain, emotional pacing,
 * and per-shot Hindi/English action keywords) and configures the entire MP4 Studio in one pass:
 *  - Brand Theme & Tone (Vedic / Astrology -> Calm & Devotional, Stories & Narratives, Motivation -> High-Impact)
 *  - Visual Engine (Faceless 3D Character: OFF + Auto 3D Mix)
 *  - Per-shot native Script-Driven Animations (Kundli House Lights Up, Planet Moves Into House,
 *    Diya Flame Ignites, Kalash Fills, Blocked Path Opens, Mantra Mala Beads Count, etc.)
 *  - Clean, complete 2–4 word thematic sub-labels (zero mid-sentence fragments or dangling postpositions)
 *  - Matching Instrumental BGM (Vedic Tanpura, Cinematic Rise, Mystery Pad, etc.)
 */

import {
  CreatorBrandProfile,
  ScriptLanguageId,
  VideoToneId,
  VisualPresetId,
} from '../data/creatorPresets';
import { CinemaVisualStyleMode } from './cinemaMixEngine';
import type { BrowserMotionThemeId } from './motionThemes';
import { NormalizedStoryboardDoc, StoryboardSceneItem } from './mp4DirectorService';
import { BgmMode, BGM_MOOD_OPTIONS } from './proceduralAudioEngine';
import {
  compileShotDirectorSpec,
  DIRECTOR_ACTION_LIBRARY,
  DirectorActionId,
  DirectorLayoutVariant,
} from './scriptAnimationDirector';
import {
  loadSelfCodedAnimations,
  matchSelfCodedAnimationForText,
} from './selfCodingCanvasEngine';

const AUTOPILOT_STORAGE_KEY = 'omniflow_mp4_autopilot_mode_v1';

export function loadPersistedAutoPilotEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(AUTOPILOT_STORAGE_KEY);
    if (raw === 'false' || raw === '0') return false;
    return true; // Default ON for Zero-Touch Auto-Pilot Studio
  } catch {
    return true;
  }
}

export function savePersistedAutoPilotEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(AUTOPILOT_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

// Hindi postpositions, auxiliary verbs, and conjunctions that must NEVER begin a standalone sub-label
const INVALID_LEADING_FRAGMENT_RE =
  /^(?:हैं|है|था|थी|थे|हो|होगी|होगा|होंगे|में|मे|के|की|का|को|से|पर|ने|और|या|तो|भी|कि|जो|जब|तब|अगर|यदि|लेकिन|परंतु|मगर|क्योंकि|इसलिए|ताकि|द्वारा|लिए|साथ|बाद|पहले|अंदर|बाहर|ऊपर|नीचे|कर|करके|करते|करता|करती|रहा|रही|रहे|जाता|जाती|जाते|गया|गई|गए|देता|देती|लेता|लेती|मिलता|मिलती|सकता|सकती|सकते|चाहिए|हुए|हुई|हुआ|is|are|was|were|be|been|being|in|of|to|for|with|and|or|but|that|which|from|by|at|on|as|into|onto|then|than|so|if|yet|nor|a|an|the)\b/iu;

// Dangling endings that indicate a truncated mid-sentence clause
const INVALID_TRAILING_FRAGMENT_RE =
  /(?:\.\.\.|…|[—–\-:,;/]$|\s+(?:में|मे|के|की|का|को|से|पर|ने|और|या|तो|कि|जो|जब|तब|अगर|यदि|द्वारा|लिए|साथ|या|एक|भी|ही|in|of|to|for|with|and|or|the|a|an|is|are|was|were|that|which|from|by|at|on|into|your|our|their|his|her))$/iu;

const VEDIC_HINDI_ACTION_LABELS: Record<DirectorActionId, string> = {
  kundli_house_lights_up: 'कुंडली का प्रमुख भाव',
  planet_moves_into_house: 'ग्रह गोचर का प्रभाव',
  saturn_rings_rotate: 'शनि देव का संकेत',
  diya_flame_ignites: 'पावन संध्या दीपक',
  mantra_mala_beads_count: 'पावन मंत्र जाप',
  kalash_fills: 'धन समृद्धि योग',
  blocked_path_opens: 'सफलता का मार्ग',
  walker_stops_at_wall: 'अदृश्य बाधा संकेत',
  ai_slow_motion: 'गुप्त वैदिक सूत्र',
};

const UNIVERSAL_HINDI_ACTION_LABELS: Record<DirectorActionId, string> = {
  kundli_house_lights_up: 'मुख्य जीवन संकेत',
  planet_moves_into_house: 'समय का बड़ा मोड़',
  saturn_rings_rotate: 'धैर्य और कर्म शक्ति',
  diya_flame_ignites: 'नई ऊर्जा की शुरुआत',
  mantra_mala_beads_count: 'एकाग्रता का अभ्यास',
  kalash_fills: 'प्रगति और समृद्धि',
  blocked_path_opens: 'सफलता का नया द्वार',
  walker_stops_at_wall: 'असली चुनौती समझें',
  ai_slow_motion: 'कहानी का मुख्य मोड़',
};

const ENGLISH_ACTION_LABELS: Record<DirectorActionId, string> = {
  kundli_house_lights_up: 'Key Chart Alignment',
  planet_moves_into_house: 'Planetary Transit Shift',
  saturn_rings_rotate: 'Saturn Cycle Insight',
  diya_flame_ignites: 'Spark Of Clarity',
  mantra_mala_beads_count: 'Focused Daily Rhythm',
  kalash_fills: 'Rising Abundance',
  blocked_path_opens: 'Breakthrough Path Ahead',
  walker_stops_at_wall: 'The Hidden Obstacle',
  ai_slow_motion: 'Key Turning Point',
};

function deriveThematicFallbackLabel(params: {
  action?: DirectorActionId;
  sceneType?: string;
  narration?: string;
  isHindi: boolean;
  isVedic: boolean;
  shotIndex: number;
  totalShots: number;
}): string {
  const { action, sceneType, narration = '', isHindi, isVedic, shotIndex, totalShots } = params;
  const lower = narration.toLowerCase();

  if (sceneType === 'cta_seal' || (totalShots > 1 && shotIndex === totalShots - 1)) {
    if (isHindi) return isVedic ? 'सटीक वैदिक मार्गदर्शन' : 'आज ही शुरुआत करें';
    return isVedic ? 'Personal Vedic Guidance' : 'Take Action Today';
  }

  // Keyword-specific complete 2–4 word phrases for high editorial precision
  if (isHindi) {
    if (/शनि|साढ़ेसाती|ढैय्या/.test(lower)) return 'शनि देव की दृष्टि';
    if (/कुंडली|कुण्डली|भाव|लग्न/.test(lower)) return 'जीवन का मानचित्र';
    if (/गोचर|राशि\s*परिवर्तन|प्रवेश/.test(lower)) return 'ग्रहों की शुभ गति';
    if (/दीपक|दीप|दिया|आरती|कपूर/.test(lower)) return 'पावन दीपक उपाय';
    if (/माला|108|मंत्र|जाप|जप/.test(lower)) return 'मंत्र जाप की शक्ति';
    if (/कलश|लक्ष्मी|धन|समृद्धि|तिजोरी|व्यापार/.test(lower)) return 'धन समृद्धि कलश';
    if (/रास्ता\s*खुल|मार्ग\s*खुल|समाधान|उपाय|सफलता/.test(lower)) return 'सफलता का मार्ग';
    if (/रुकावट|बाधा|अड़चन|अटक|दोष|परेशानी/.test(lower)) return 'अदृश्य बाधा संकेत';
    if (/तरंग|ऊर्जा|कंपन|संकेत/.test(lower)) return 'अदृश्य ऊर्जा संकेत';
    if (action && isVedic && VEDIC_HINDI_ACTION_LABELS[action]) {
      return VEDIC_HINDI_ACTION_LABELS[action];
    }
    if (action && UNIVERSAL_HINDI_ACTION_LABELS[action]) {
      return UNIVERSAL_HINDI_ACTION_LABELS[action];
    }
    const fallbacksHi = isVedic
      ? ['गुप्त ज्योतिष सूत्र', 'ग्रहों का संदेश', 'पावन वैदिक ज्ञान', 'शुभ फल संकेत']
      : ['असली कहानी जानें', 'बड़ा बदलाव समझें', 'मुख्य जीवन सूत्र', 'सफलता का रहस्य'];
    return fallbacksHi[shotIndex % fallbacksHi.length];
  }

  if (action && ENGLISH_ACTION_LABELS[action]) {
    return ENGLISH_ACTION_LABELS[action];
  }
  const fallbacksEn = [
    'The Core Insight',
    'Key Turning Point',
    'Hidden Pattern Revealed',
    'The Real Breakthrough',
  ];
  return fallbacksEn[shotIndex % fallbacksEn.length];
}

/**
 * Guarantees every shot's white sub-label is a clean, complete 2–4 word thematic phrase.
 * Never allows mid-sentence fragments starting with "हैं...", "में...", dangling postpositions,
 * trailing ellipses, raw URLs, or truncated words.
 */
export function sanitizeThematicSubLabel(params: {
  rawCaption?: string;
  rawKicker?: string;
  narration?: string;
  action?: DirectorActionId;
  sceneType?: string;
  isHindi: boolean;
  isVedic: boolean;
  shotIndex: number;
  totalShots: number;
}): string {
  const {
    rawCaption = '',
    rawKicker = '',
    narration = '',
    action,
    sceneType,
    isHindi,
    isVedic,
    shotIndex,
    totalShots,
  } = params;

  const RAW_SHOT_DEBUG_LABEL_RE = /^(?:shot|शॉट|scene|सीन|slide|स्लाइड|clip|क्लिप)\s*#?\d+$/i;

  const isCleanCompletePhrase = (candidate: string): string | null => {
    const cleaned = candidate
      .replace(/<break\b[^>]*\/?>/gi, ' ')
      .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
      .replace(/["""'«»[\]()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleaned || cleaned.length < 4) return null;
    // Never render raw "Shot 2", "Shot 5", "शॉट 3", "Scene 1" debug labels on video canvas
    if (RAW_SHOT_DEBUG_LABEL_RE.test(cleaned)) return null;
    // Reject explicit ellipsis / truncation markers
    if (/(?:\.\.\.|…)/.test(cleaned)) return null;

    // Strip benign trailing sentence punctuation for clean display pill
    const trimmed = cleaned.replace(/[।.!?]+$/u, '').trim();
    if (!trimmed || RAW_SHOT_DEBUG_LABEL_RE.test(trimmed)) return null;

    if (INVALID_LEADING_FRAGMENT_RE.test(trimmed)) return null;
    if (INVALID_TRAILING_FRAGMENT_RE.test(trimmed)) return null;

    const words = trimmed.split(/\s+/).filter(Boolean);
    if (words.length < 2 || words.length > 5) return null;

    // Reject single-char dangling final word (e.g. truncated syllable)
    const lastWord = words[words.length - 1];
    if (lastWord.length <= 1 && !/^[0-9]$/.test(lastWord)) return null;

    // If 5 words, trim to 4 only if the 4th word is not a dangling postposition
    if (words.length === 5) {
      const fourWord = words.slice(0, 4).join(' ');
      if (!INVALID_TRAILING_FRAGMENT_RE.test(fourWord)) {
        return fourWord;
      }
      return null;
    }

    return words.join(' ');
  };

  const cleanCap = isCleanCompletePhrase(rawCaption);
  if (cleanCap) return cleanCap;

  const cleanKick = isCleanCompletePhrase(rawKicker);
  if (cleanKick) return cleanKick;

  // Try extracting a clean 2–4 word meaningful phrase directly from this shot's Hindi/English narration
  const cleanNarrationPhrase = (() => {
    const firstClause = narration
      .replace(/<break\b[^>]*\/?>/gi, ' ')
      .replace(/[*_`~"""'«»[\]()]/g, ' ')
      .split(/[।?!,;:—–\-\n]/)[0]
      ?.replace(/\s+/g, ' ')
      .trim();
    if (!firstClause) return null;
    const words = firstClause.split(' ').filter((w) => w.length > 1);
    for (const take of [4, 3, 2]) {
      if (words.length >= take) {
        const cand = words.slice(0, take).join(' ');
        const checked = isCleanCompletePhrase(cand);
        if (checked) return checked;
      }
    }
    return null;
  })();
  if (cleanNarrationPhrase) return cleanNarrationPhrase;

  return deriveThematicFallbackLabel({
    action,
    sceneType,
    narration,
    isHindi,
    isVedic,
    shotIndex,
    totalShots,
  });
}

export interface AutoPilotAnalysisResult {
  domain: 'vedic_astrology' | 'storytelling' | 'motivation' | 'educational' | 'general_shorts';
  domainLabel: string;
  visualPreset: VisualPresetId;
  tone: VideoToneId;
  toneLabel: string;
  language: ScriptLanguageId;
  languageLabel: string;
  recommendedBgm: BgmMode;
  recommendedBgmLabel: string;
  recommendedMotionTheme: BrowserMotionThemeId;
  visualStyleMode: CinemaVisualStyleMode;
  enable3dCharacter: boolean;
  assignedActions: Array<{
    shotIndex: number;
    action: DirectorActionId;
    actionLabel: string;
    triggerWord: string;
  }>;
  enrichedStoryboard: NormalizedStoryboardDoc;
  summaryLine: string;
}

function detectScriptLanguage(text: string, fallbackLang: ScriptLanguageId): ScriptLanguageId {
  const devanagariCount = (text.match(/[\u0900-\u097F]/g) || []).length;
  if (devanagariCount >= 8) return 'hindi_devanagari';
  const lower = text.toLowerCase();
  const hinglishHits = (
    lower.match(
      /\b(kya|kaise|kyun|aapka|aapke|jeevan|kundli|shani|rahu|ketu|upay|banao|karo|raha|rahi|hota|hoti|mein|nahi|sabse|zindagi|kahani|safalta)\b/g,
    ) || []
  ).length;
  if (hinglishHits >= 3) return 'hinglish';
  if (/[a-zA-Z]{10,}/.test(text)) return 'english';
  return fallbackLang;
}

function detectScriptDomain(text: string): {
  domain: AutoPilotAnalysisResult['domain'];
  domainLabel: string;
  visualPreset: VisualPresetId;
  tone: VideoToneId;
  toneLabel: string;
  bgm: BgmMode;
  motionTheme: BrowserMotionThemeId;
} {
  const lower = text.toLowerCase();

  const vedicScore = (
    lower.match(
      /(कुंडली|कुण्डली|ज्योतिष|शनि|साढ़ेसाती|ढैय्या|राहु|केतु|बृहस्पति|गुरु\s*गोचर|मंगल|शुक्र|बुध|ग्रह|भाव|राशि|नक्षत्र|मंत्र|उपाय|दीपक|कलश|माला|पूजा|आचार्य|पंडित|पण्डित|वास्तु|लक्ष्मी|महादेव|शिव|हनुमान|kundli|kundali|jyotish|astrology|vedic|shani|rahu|ketu|mantra|diya|kalash|horoscope|zodiac|graha)/g,
    ) || []
  ).length;

  const motivationScore = (
    lower.match(
      /(सफलता|मोटिवेशन|आत्मविश्वास|लक्ष्य|मेहनत|जीत|हार|सपने|हिम्मत|संघर्ष|अनुशासन|आदत|फोकस|motivation|mindset|discipline|success|hustle|focus|habit|grind|winner|unstoppable|growth|breakthrough|achieve|believe|never give up)/g,
    ) || []
  ).length;

  const storyScore = (
    lower.match(
      /(कहानी|किस्सा|इतिहास|राजा|संत|गाँव|एक\s*बार|सदियों\s*पहले|रहस्य|अनसुनी|घटना|यात्रा|story|once upon|history|ancient|forgotten|mystery|secret|legend|tale|journey|inventor|discovered|century)/g,
    ) || []
  ).length;

  const eduScore = (
    lower.match(
      /(विज्ञान|तकनीक|कैसे\s*काम|नियम|डेटा|फैक्ट्स|रिसर्च|कोडिंग|फाइनेंस|निवेश|science|how\s+does|explained|algorithm|finance|invest|facts|data|technology|physics|biology|tutorial)/g,
    ) || []
  ).length;

  if (vedicScore >= 2) {
    return {
      domain: 'vedic_astrology',
      domainLabel: 'Vedic / Astrology',
      visualPreset: 'vedic_astrology',
      tone: 'calm_spiritual',
      toneLabel: 'Calm & Devotional',
      bgm: 'vedic_tanpura',
      motionTheme: 'inside-out',
    };
  }

  if (motivationScore >= 2 && motivationScore >= storyScore) {
    return {
      domain: 'motivation',
      domainLabel: 'Motivation & Mindset',
      visualPreset: 'motivation',
      tone: 'motivational',
      toneLabel: 'High-Impact',
      bgm: 'cinematic_rise',
      motionTheme: 'anime-dramatic',
    };
  }

  if (storyScore >= 2) {
    return {
      domain: 'storytelling',
      domainLabel: 'Stories & Narratives',
      visualPreset: 'storytelling',
      tone: 'storytelling',
      toneLabel: 'Narrative Story',
      bgm: 'mystery_suspense',
      motionTheme: 'stick-story',
    };
  }

  if (eduScore >= 2) {
    return {
      domain: 'educational',
      domainLabel: 'Educational / Explainer',
      visualPreset: 'educational',
      tone: 'educational',
      toneLabel: 'Clear Explainer',
      bgm: 'tech_cyber',
      motionTheme: 'paper-atlas',
    };
  }

  // Fallback check: single strong Vedic keyword still routes cleanly to Vedic
  if (vedicScore === 1) {
    return {
      domain: 'vedic_astrology',
      domainLabel: 'Vedic / Astrology',
      visualPreset: 'vedic_astrology',
      tone: 'calm_spiritual',
      toneLabel: 'Calm & Devotional',
      bgm: 'vedic_tanpura',
      motionTheme: 'inside-out',
    };
  }

  return {
    domain: 'general_shorts',
    domainLabel: 'General Shorts',
    visualPreset: 'general_shorts',
    tone: 'engaging',
    toneLabel: 'Engaging & Punchy',
    bgm: 'cinematic_rise',
    motionTheme: 'inside-out',
  };
}

/**
 * Runs a complete 1-pass Script-Driven Zero-Touch Auto-Pilot analysis & enrichment
 * over the active storyboard and script.
 */
export function runScriptAutoPilot(params: {
  storyboard: NormalizedStoryboardDoc;
  brand: CreatorBrandProfile;
  topicHint?: string;
}): AutoPilotAnalysisResult {
  const { storyboard, brand, topicHint = '' } = params;
  const fullScriptText = [
    topicHint,
    storyboard.title,
    storyboard.narration,
    ...storyboard.scenes.map((s) => `${s.kicker || ''} ${s.caption || ''} ${s.narration || ''}`),
  ]
    .filter(Boolean)
    .join(' ');

  const detectedDomain = detectScriptDomain(fullScriptText);
  const detectedLang = detectScriptLanguage(fullScriptText, brand.language);
  const isHindi = detectedLang === 'hindi_devanagari';
  const isVedic = detectedDomain.visualPreset === 'vedic_astrology';

  let prevLayout: DirectorLayoutVariant | undefined;
  const assignedActions: AutoPilotAnalysisResult['assignedActions'] = [];
  const totalShots = storyboard.scenes.length;
  const savedSelfCodedAnimations = loadSelfCodedAnimations();

  const enrichedScenes: StoryboardSceneItem[] = storyboard.scenes.map((scene, idx) => {
    // Re-compile fresh script-driven action from each shot's Hindi/English keywords
    const compiledSpec = compileShotDirectorSpec(
      {
        narration: scene.narration,
        caption: scene.caption,
        kicker: scene.kicker,
        title: scene.title,
        camera_move: scene.camera_move,
        directorSpec: undefined, // Force fresh keyword-driven assignment in Auto-Pilot
      },
      idx,
      prevLayout,
    );
    prevLayout = compiledSpec.layout_variant;

    const cleanSubLabel = sanitizeThematicSubLabel({
      rawCaption: scene.caption,
      rawKicker: scene.kicker,
      narration: scene.narration,
      action: compiledSpec.action,
      sceneType: scene.scene_type,
      isHindi,
      isVedic,
      shotIndex: idx,
      totalShots,
    });

    // Match any saved AI Self-Coded 3D Animation by Hindi/English keywords (preserve explicit manual choice)
    const shotTextForMatch = `${scene.kicker || ''} ${scene.caption || ''} ${scene.narration || ''} ${scene.imagePrompt || ''}`;
    const matchedSelfCoded =
      !scene.customAnim?.selfCodedAnimationId && savedSelfCodedAnimations.length > 0
        ? matchSelfCodedAnimationForText(shotTextForMatch, savedSelfCodedAnimations)
        : null;

    const nextCustomAnim = matchedSelfCoded
      ? {
          ...(scene.customAnim || {}),
          selfCodedAnimationId: matchedSelfCoded.id,
          summaryLabel: `AI 3D: ${matchedSelfCoded.name}`,
        }
      : scene.customAnim;

    const actionMeta = DIRECTOR_ACTION_LIBRARY[compiledSpec.action];
    assignedActions.push({
      shotIndex: idx,
      action: compiledSpec.action,
      actionLabel: matchedSelfCoded
        ? `AI 3D: ${matchedSelfCoded.name}`
        : actionMeta?.label || compiledSpec.action,
      triggerWord: compiledSpec.trigger_word,
    });

    return {
      ...scene,
      caption: cleanSubLabel,
      directorSpec: compiledSpec,
      ...(nextCustomAnim ? { customAnim: nextCustomAnim } : {}),
    };
  });

  const enrichedStoryboard: NormalizedStoryboardDoc = {
    ...storyboard,
    language: detectedLang,
    preset: detectedDomain.visualPreset,
    tone: detectedDomain.toneLabel,
    scenes: enrichedScenes,
  };

  const bgmMeta = BGM_MOOD_OPTIONS.find((b) => b.id === detectedDomain.bgm);
  const recommendedBgmLabel = bgmMeta?.shortLabel || detectedDomain.bgm;
  const languageLabel =
    detectedLang === 'hindi_devanagari'
      ? 'Hindi (Devanagari)'
      : detectedLang === 'hinglish'
        ? 'Hinglish'
        : 'English';

  const nativeActionCount = assignedActions.filter((a) => a.action !== 'ai_slow_motion').length;

  return {
    domain: detectedDomain.domain,
    domainLabel: detectedDomain.domainLabel,
    visualPreset: detectedDomain.visualPreset,
    tone: detectedDomain.tone,
    toneLabel: detectedDomain.toneLabel,
    language: detectedLang,
    languageLabel,
    recommendedBgm: detectedDomain.bgm,
    recommendedBgmLabel,
    recommendedMotionTheme: detectedDomain.motionTheme,
    visualStyleMode: 'auto_cinema_mix',
    enable3dCharacter: false,
    assignedActions,
    enrichedStoryboard,
    summaryLine: `${detectedDomain.domainLabel} (${detectedDomain.toneLabel}) · Faceless Auto 3D Mix · ${nativeActionCount}/${totalShots} Script Actions · BGM: ${recommendedBgmLabel}`,
  };
}
