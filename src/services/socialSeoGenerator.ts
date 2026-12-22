/**
 * Universal Cross-Platform SEO Metadata Engine (YouTube Shorts, Instagram Reels, Facebook Reels)
 *
 * Enforces strict quality rules across MP4 Director, Simple Mode, and Pro Mode (0-token local compiler):
 *  1. SEO Title (60–85 chars): Primary search keyword + high-curiosity / clear-benefit hook in video's language.
 *  2. Structured Long-Form Description (150–300 words):
 *     - Opening 2-line keyword-rich hook
 *     - "इस वीडियो में क्या जानेंगे" / "Is Video Me Kya Janenge" / "Key Takeaways" (3–4 shot bullets)
 *     - Practical insight + Natural Brand & Link CTA (omitted cleanly if blank or generic)
 *     - "Related Searches / Keywords" (5–8 topic-relevant search phrases)
 *  3. Targeted Non-Random Hashtags (8–12 tags):
 *     - 3 broad niche tags + 4–6 exact script/entity tags + 2–3 format/brand tags.
 *  4. 100% universal across all niches and languages (Hindi Devanagari, Hinglish, English).
 */

import { CreatorBrandProfile, VisualPresetId } from '../data/creatorPresets';
import { NormalizedStoryboardDoc, StoryboardSeoMetadata } from './mp4DirectorService';

export interface ViralSocialSeoPack {
  title: string;
  description: string;
  hashtags: string[];
  hashtagsLine: string;
  relatedKeywords: string[];
  descriptionAndHashtagsCopyText: string;
  fullCopyText: string;
  titleCharCount: number;
  descriptionWordCount: number;
  languageMode: 'hindi' | 'hinglish' | 'english';
  source: 'storyboard_ai' | 'deterministic_engine';
}

type SeoLanguageMode = 'hindi' | 'hinglish' | 'english';

const GENERIC_BRAND_NAMES = new Set([
  'my creator studio',
  'creator studio',
  'omniflow studio',
  'omniflow',
  'video studio',
  'default studio',
  'your brand',
  'brand name',
]);

const GENERIC_CTA_VALUES = new Set([
  '@mycreatorhandle',
  'subscribe & follow',
  'follow for daily videos',
  'your website',
  'example.com',
]);

const STOPWORDS = new Set([
  // English stopwords
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'about', 'what', 'when',
  'where', 'which', 'while', 'have', 'has', 'had', 'will', 'would', 'could', 'should', 'their',
  'there', 'these', 'those', 'they', 'them', 'then', 'than', 'very', 'just', 'more', 'most',
  'only', 'also', 'over', 'such', 'make', 'made', 'does', 'doing', 'done', 'being', 'been',
  'here', 'video', 'short', 'shorts', 'reel', 'reels', 'watch', 'today', 'know', 'every',
  'really', 'actually', 'simply', 'simple', 'easily', 'always', 'never', 'first', 'second',
  'third', 'after', 'before', 'because', 'through', 'during', 'without', 'within', 'around',
  // Hinglish stopwords
  'kaise', 'kya', 'kyun', 'kyu', 'mein', 'me', 'hai', 'hain', 'hota', 'hoti', 'hote', 'karo',
  'karein', 'karna', 'karte', 'karti', 'aapka', 'aapki', 'aapke', 'aap', 'aur', 'par', 'liye',
  'banao', 'bana', 'wala', 'wali', 'wale', 'ek', 'do', 'teen', 'bahut', 'sabse', 'sirf', 'bhi',
  'nahi', 'nahin', 'lekin', 'magar', 'agar', 'toh', 'jab', 'tab', 'yeh', 'ye', 'woh', 'wo',
  'isse', 'iske', 'iska', 'iski', 'apne', 'apni', 'apna', 'hum', 'tum', 'unke', 'unka', 'unki',
  'batao', 'samjho', 'dekho', 'suno', 'baat', 'tarah', 'saath', 'bina', 'baad', 'pehle', 'har',
  'kuch', 'koi', 'sab', 'abhi', 'aaj', 'kal', 'hindi', 'english', 'hinglish', 'script', 'shot',
  'scene', 'min', 'sec', 'second', 'minute',
  // Hindi Devanagari stopwords
  'और', 'का', 'की', 'के', 'को', 'में', 'से', 'पर', 'है', 'हैं', 'था', 'थी', 'थे', 'होता',
  'होती', 'होते', 'करें', 'करना', 'करते', 'करता', 'करती', 'आपका', 'आपकी', 'आपके', 'आप',
  'यह', 'ये', 'वह', 'वे', 'इस', 'उस', 'इन', 'उन', 'लिए', 'साथ', 'बिना', 'बाद', 'पहले',
  'क्या', 'क्यों', 'कैसे', 'कब', 'कहाँ', 'जब', 'तब', 'अगर', 'तो', 'भी', 'नहीं', 'लेकिन',
  'मगर', 'बहुत', 'सबसे', 'सिर्फ', 'केवल', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'हर', 'कुछ',
  'कोई', 'सब', 'अभी', 'आज', 'कल', 'अपने', 'अपनी', 'अपना', 'हम', 'तुम', 'उन्हें', 'उनका',
  'वीडियो', 'शॉर्ट', 'रील', 'स्क्रिप्ट', 'देखें', 'जानें', 'समझें', 'बनाएं', 'बताएं',
]);

function stripMarkup(text: string): string {
  return (text || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[(?:female|male|swara|madhur|pause[^\]]*)\]/gi, ' ')
    .replace(/[*_`~#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function countWords(text: string): number {
  const cleaned = stripMarkup(text)
    .replace(/[^\p{L}\p{N}\u0900-\u097F\s'-]/gu, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter((w) => w.length > 0).length;
}

function isRealBrandName(name?: string): boolean {
  const clean = (name || '').trim();
  if (clean.length < 2) return false;
  return !GENERIC_BRAND_NAMES.has(clean.toLowerCase());
}

function isRealWebsiteCta(cta?: string): boolean {
  const clean = (cta || '').trim();
  if (clean.length < 3) return false;
  return !GENERIC_CTA_VALUES.has(clean.toLowerCase());
}

function detectSeoLanguage(
  storyboard: NormalizedStoryboardDoc,
  brand: CreatorBrandProfile,
  allText: string,
): SeoLanguageMode {
  const devanagariCount = (allText.match(/[\u0900-\u097F]/g) || []).length;
  const latinCount = (allText.match(/[A-Za-z]/g) || []).length;
  if (devanagariCount >= 18 || (storyboard.language === 'hindi_devanagari' && devanagariCount >= 6)) {
    return 'hindi';
  }
  if (
    storyboard.language === 'hinglish' ||
    brand.language === 'hinglish' ||
    /\b(kaise|kyun|kyu|kya|banao|samjho|fayda|zindagi|kundli|kundali|upay|paise|mehnat|safalta|kahani|jankari|karo|hain|hota)\b/i.test(
      allText,
    )
  ) {
    return 'hinglish';
  }
  if (storyboard.language === 'hindi_devanagari' && latinCount < 20) {
    return 'hindi';
  }
  return 'english';
}

function detectEffectiveNiche(
  storyboard: NormalizedStoryboardDoc,
  brand: CreatorBrandProfile,
  allText: string,
): VisualPresetId {
  const preset = storyboard.preset || brand.visualPreset || 'general_shorts';
  const lower = allText.toLowerCase();

  // Respect explicit non-generic preset first, then verify against content signals
  const hasVedicSignal =
    /(कुंडली|ज्योतिष|ग्रह|शनि|गुरु|मंगल|सूर्य|चंद्र|बुध|शुक्र|राहु|केतु|वास्तु|पंचांग|राशिफल|उपाय|मंत्र|भाव|दशा|गोचर|kundali|kundli|jyotish|astrology|vastu|shani|surya|chandra|mangal|budh|guru|shukra|rahu|ketu|rashifal|horoscope|graha|transit|nakshatra)/i.test(
      lower,
    );
  if (preset === 'vedic_astrology' || hasVedicSignal) {
    return 'vedic_astrology';
  }
  if (
    preset === 'finance_facts' ||
    /(sip|compounding|mutual\s*fund|stock\s*market|invest|salary|budget|wealth|crorepati|tax|business\s*model|economy|inflation|निवेश|पैसा|व्यापार|बजट|शेयर)/i.test(
      lower,
    )
  ) {
    return 'finance_facts';
  }
  if (
    preset === 'educational' ||
    /(quantum|science|physics|biology|history|ai\s|algorithm|study|exam|memory|explained|how\s+\w+\s+works|विज्ञान|इतिहास|तकनीक|पढ़ाई|परीक्षा)/i.test(
      lower,
    )
  ) {
    return 'educational';
  }
  if (
    preset === 'storytelling' ||
    /(kahani|story|parable|fable|twist|suspense|moral|कहानी|किस्सा|दोस्त|राजा|गाँव)/i.test(lower)
  ) {
    return 'storytelling';
  }
  if (
    preset === 'motivation' ||
    /(discipline|mindset|focus|procrastination|failure|resilience|consistency|confidence|सफलता|मेहनत|अनुशासन|हिम्मत|आत्मविश्वास)/i.test(
      lower,
    )
  ) {
    return 'motivation';
  }
  return preset;
}

interface ExtractedEntity {
  display: string;
  tag: string;
  score: number;
}

const DOMAIN_ENTITY_DICTIONARY: Array<{
  pattern: RegExp;
  displayHi: string;
  displayEn: string;
  tag: string;
}> = [
  { pattern: /\bshani\b|शनि/i, displayHi: 'शनि ग्रह', displayEn: 'Shani', tag: '#ShaniDev' },
  { pattern: /\bsurya\b|सूर्य/i, displayHi: 'सूर्य ग्रह', displayEn: 'Surya', tag: '#SuryaGraha' },
  { pattern: /\bchandra\b|चंद्र/i, displayHi: 'चंद्र ग्रह', displayEn: 'Chandra', tag: '#ChandraGraha' },
  { pattern: /\bmangal\b|मंगल/i, displayHi: 'मंगल ग्रह', displayEn: 'Mangal', tag: '#MangalGraha' },
  { pattern: /\bbudh\b|बुध/i, displayHi: 'बुध ग्रह', displayEn: 'Budh', tag: '#BudhGraha' },
  { pattern: /\bguru\b|बृहस्पति|गुरु/i, displayHi: 'गुरु बृहस्पति', displayEn: 'Guru Jupiter', tag: '#GuruGraha' },
  { pattern: /\bshukra\b|शुक्र/i, displayHi: 'शुक्र ग्रह', displayEn: 'Shukra', tag: '#ShukraGraha' },
  { pattern: /\brahu\b|राहु/i, displayHi: 'राहु ग्रह', displayEn: 'Rahu', tag: '#RahuKetu' },
  { pattern: /\bketu\b|केतु/i, displayHi: 'केतु ग्रह', displayEn: 'Ketu', tag: '#KetuGraha' },
  { pattern: /sade\s*sati|साढ़े\s*साती/i, displayHi: 'शनि साढ़ेसाती', displayEn: 'Shani Sade Sati', tag: '#ShaniSadeSati' },
  { pattern: /kundali|kundli|कुंडली/i, displayHi: 'कुंडली विश्लेषण', displayEn: 'Kundali', tag: '#KundaliAnalysis' },
  { pattern: /vastu|वास्तु/i, displayHi: 'वास्तु शास्त्र', displayEn: 'Vastu', tag: '#VastuShastra' },
  { pattern: /gochar|transit|गोचर/i, displayHi: 'ग्रह गोचर', displayEn: 'Planetary Transit', tag: '#GrahaGochar' },
  { pattern: /upay|remed|उपाय/i, displayHi: 'वैदिक उपाय', displayEn: 'Vedic Remedies', tag: '#VedicRemedies' },
  { pattern: /\bsip\b|एसआईपी/i, displayHi: 'SIP निवेश', displayEn: 'SIP Investing', tag: '#SIPInvesting' },
  { pattern: /compounding|कंपाउंडिंग/i, displayHi: 'कंपाउंडिंग', displayEn: 'Compounding', tag: '#Compounding' },
  { pattern: /mutual\s*fund|म्यूचुअल\s*फंड/i, displayHi: 'म्यूचुअल फंड', displayEn: 'Mutual Funds', tag: '#MutualFunds' },
  { pattern: /stock\s*market|शेयर\s*बाजार/i, displayHi: 'शेयर बाजार', displayEn: 'Stock Market', tag: '#StockMarket' },
  { pattern: /budget|बजट/i, displayHi: 'स्मार्ट बजटिंग', displayEn: 'Smart Budgeting', tag: '#BudgetingTips' },
  { pattern: /quantum|क्वांटम/i, displayHi: 'क्वांटम कंप्यूटिंग', displayEn: 'Quantum Computing', tag: '#QuantumComputing' },
  { pattern: /\bai\b|artificial\s*intelligence|एआई/i, displayHi: 'AI तकनीक', displayEn: 'AI Technology', tag: '#AIExplained' },
  { pattern: /productivity|प्रोडक्टिविटी/i, displayHi: 'प्रोडक्टिविटी', displayEn: 'Productivity', tag: '#ProductivityTips' },
  { pattern: /habit|आदत/i, displayHi: 'दैनिक आदतें', displayEn: 'Daily Habits', tag: '#DailyHabits' },
  { pattern: /discipline|अनुशासन/i, displayHi: 'अनुशासन', displayEn: 'Discipline', tag: '#SelfDiscipline' },
  { pattern: /focus|एकाग्रता/i, displayHi: 'गहरा फोकस', displayEn: 'Deep Focus', tag: '#DeepFocus' },
  { pattern: /psychology|मनोविज्ञान/i, displayHi: 'मनोविज्ञान', displayEn: 'Psychology', tag: '#PsychologyFacts' },
  { pattern: /sleep|नींद/i, displayHi: 'बेहतर नींद', displayEn: 'Sleep Science', tag: '#SleepTips' },
  { pattern: /startup|business|व्यापार|बिज़नेस/i, displayHi: 'बिज़नेस रणनीति', displayEn: 'Business Strategy', tag: '#BusinessTips' },
];

function extractTopicEntities(
  topic: string,
  allText: string,
  lang: SeoLanguageMode,
): ExtractedEntity[] {
  const results: ExtractedEntity[] = [];
  const seenTags = new Set<string>();

  // 1. High-precision known domain entities present in the actual script
  for (const entry of DOMAIN_ENTITY_DICTIONARY) {
    if (entry.pattern.test(allText)) {
      const key = entry.tag.toLowerCase();
      if (!seenTags.has(key)) {
        seenTags.add(key);
        results.push({
          display: lang === 'hindi' ? entry.displayHi : entry.displayEn,
          tag: entry.tag,
          score: 10,
        });
      }
    }
  }

  // 2. Frequency-weighted real content words from topic + script (zero random words)
  const freq = new Map<string, { raw: string; count: number }>();
  const addTokens = (src: string, weight: number) => {
    const tokens = stripMarkup(src)
      .split(/[\s,।.|:/\-!?()[\]"'“”‘’]+/)
      .map((w) => w.replace(/[^\p{L}\p{N}\u0900-\u097F]/gu, ''))
      .filter((w) => w.length >= 3 && !/^\d+$/.test(w));
    for (const token of tokens) {
      const lower = token.toLowerCase();
      if (STOPWORDS.has(lower) || STOPWORDS.has(token)) continue;
      const prev = freq.get(lower);
      if (prev) {
        prev.count += weight;
      } else {
        freq.set(lower, { raw: token, count: weight });
      }
    }
  };

  addTokens(topic, 4);
  addTokens(allText, 1);

  const sortedTokens = Array.from(freq.values()).sort((a, b) => b.count - a.count);
  for (const item of sortedTokens) {
    if (results.length >= 10) break;
    const isLatin = /^[A-Za-z0-9]+$/.test(item.raw);
    const tagBody = isLatin
      ? item.raw.charAt(0).toUpperCase() + item.raw.slice(1)
      : item.raw;
    const tag = `#${tagBody.slice(0, 24)}`;
    const tagKey = tag.toLowerCase();
    if (tagBody.length < 3 || seenTags.has(tagKey)) continue;
    seenTags.add(tagKey);
    results.push({
      display: item.raw,
      tag,
      score: item.count,
    });
  }

  return results;
}

function getBroadNicheTags(niche: VisualPresetId, lang: SeoLanguageMode): string[] {
  switch (niche) {
    case 'vedic_astrology':
      return lang === 'hindi'
        ? ['#VedicAstrology', '#JyotishShastra', '#ज्योतिषशास्त्र']
        : ['#VedicAstrology', '#JyotishShastra', '#AstrologyExplained'];
    case 'finance_facts':
      return ['#PersonalFinance', '#FinanceTips', '#WealthBuilding'];
    case 'educational':
      return ['#EducationalVideo', '#KnowledgeShorts', '#LearnDaily'];
    case 'storytelling':
      return ['#Storytelling', '#MoralStory', '#AnimatedStory'];
    case 'motivation':
      return ['#MindsetShift', '#DailyMotivation', '#SelfImprovement'];
    case 'custom_topic':
      return ['#CreatorExplainer', '#SmartInsights', '#VisualStory'];
    case 'general_shorts':
    default:
      return ['#DailyTips', '#SmartHabits', '#KnowledgeReels'];
  }
}

function clampTitleLength(raw: string, minLen = 60, maxLen = 85): string {
  const clean = stripMarkup(raw).replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen && clean.length >= minLen) return clean;
  if (clean.length > maxLen) {
    // Trim cleanly on word boundary without cutting mid-word
    const sliced = clean.slice(0, maxLen - 1);
    const lastSpace = sliced.lastIndexOf(' ');
    const cut = lastSpace >= minLen - 8 ? sliced.slice(0, lastSpace) : sliced;
    return cut.replace(/[\s|—:\-,]+$/, '').trim();
  }
  return clean;
}

function buildStrictSeoTitle(params: {
  coreTopic: string;
  firstHook: string;
  niche: VisualPresetId;
  lang: SeoLanguageMode;
  existingAiTitle?: string;
}): string {
  const { coreTopic, firstHook, niche, lang, existingAiTitle } = params;

  // Honor AI-provided title if it already satisfies the strict 60–85 char rule and isn't vague
  if (existingAiTitle) {
    const cleanAi = stripMarkup(existingAiTitle);
    const wordCnt = countWords(cleanAi);
    if (cleanAi.length >= 58 && cleanAi.length <= 88 && wordCnt >= 6) {
      return clampTitleLength(cleanAi, 58, 85);
    }
  }

  const cleanTopic = stripMarkup(coreTopic).replace(/[।.!?]+$/, '').trim();
  const cleanHook = stripMarkup(firstHook).replace(/[।.!?]+$/, '').trim();

  const nicheBenefitSuffix: Record<VisualPresetId, Record<SeoLanguageMode, string>> = {
    vedic_astrology: {
      hindi: 'असली ज्योतिष रहस्य, सही कारण और सरल वैदिक उपाय जानें',
      hinglish: 'Asli Jyotish Logic, Prabhav aur Saral Vedic Upay Samjhein',
      english: 'Authentic Vedic Meaning, Real Impact & Practical Remedies Explained',
    },
    finance_facts: {
      hindi: 'असली गणित, बड़ी गलतियाँ और स्मार्ट नियम आसान भाषा में समझें',
      hinglish: 'Asli Ganit, Common Mistakes aur Smart Money Rules Samjhein',
      english: 'Real Math, Common Mistakes & Smart Money Rules Explained Clearly',
    },
    educational: {
      hindi: 'पूरा सच और आसान विजुअल व्याख्या एक मिनट में समझें',
      hinglish: 'Asli Concept aur Aasan Visual Breakdown 1 Minute Me Samjhein',
      english: 'Clear Visual Breakdown, Core Science & Real-World Insights',
    },
    storytelling: {
      hindi: 'एक ऐसी कहानी जिसका गहरा सबक आपकी सोच हमेशा के लिए बदल देगा',
      hinglish: 'Ek Aisi Kahani Jiska Deep Lesson Aapki Soch Badal Dega',
      english: 'A Powerful Story Whose Unexpected Lesson Changes Your Perspective',
    },
    motivation: {
      hindi: 'यह एक व्यावहारिक नियम आपकी सोच और अनुशासन को बदल देगा',
      hinglish: 'Yeh Ek Practical Mindset Rule Aapka Focus aur Discipline Badal Dega',
      english: 'The Grounded Mindset Shift That Builds Real Discipline & Clarity',
    },
    custom_topic: {
      hindi: 'पूरा विश्लेषण, मुख्य बातें और व्यावहारिक निष्कर्ष आसान भाषा में',
      hinglish: 'Complete Breakdown, Key Insights aur Practical Takeaways Samjhein',
      english: 'Complete Breakdown, Real Insights & Actionable Takeaways Explained',
    },
    general_shorts: {
      hindi: 'असली कारण और तुरंत काम आने वाले स्मार्ट नियम जानें',
      hinglish: 'Asli Sach aur Turant Kaam Aane Wale Smart Rules Samjhein',
      english: 'Key Insights, Real Facts & Practical Daily Rules Explained Fast',
    },
  };

  // Start with coreTopic + hook/benefit combination targeting 60–85 chars
  let candidate = cleanTopic;
  if (
    candidate.length < 60 &&
    cleanHook &&
    !candidate.toLowerCase().includes(cleanHook.toLowerCase())
  ) {
    candidate = `${candidate} | ${cleanHook}`;
  }
  if (candidate.length < 60) {
    candidate = `${candidate} — ${nicheBenefitSuffix[niche][lang]}`;
  }

  // If still slightly short (< 60), append concise curiosity/value tail
  if (candidate.length < 60) {
    const extraTail =
      lang === 'hindi'
        ? ' | पूरा विश्लेषण हिंदी में'
        : lang === 'hinglish'
          ? ' | Complete Hindi Guide'
          : ' | Complete Clear Guide';
    candidate = `${candidate}${extraTail}`;
  }

  return clampTitleLength(candidate, 60, 85);
}

function buildShotTakeaways(
  storyboard: NormalizedStoryboardDoc,
  coreTopic: string,
  lang: SeoLanguageMode,
): string[] {
  const bullets: string[] = [];
  const seen = new Set<string>();

  for (const sc of storyboard.scenes || []) {
    const nar = stripMarkup(sc.narration || '');
    const cap = stripMarkup(sc.caption || '');
    const line = nar.length >= 22 ? nar : cap;
    if (!line || line.length < 12) continue;
    // Skip pure closing website/subscribe CTA lines from takeaways
    if (/(subscribe|follow|website|www\.|http|लिंक|सब्सक्राइब)/i.test(line) && bullets.length >= 2) {
      continue;
    }
    const normKey = line.toLowerCase().slice(0, 32);
    if (seen.has(normKey)) continue;
    seen.add(normKey);
    const concise =
      line.length > 135 ? `${line.slice(0, 132).replace(/\s+\S*$/, '')}…` : line;
    bullets.push(concise);
    if (bullets.length >= 4) break;
  }

  // Ensure at least 3 meaningful bullets even for very short scripts
  if (bullets.length < 3) {
    const fallbacks =
      lang === 'hindi'
        ? [
            `${coreTopic} के पीछे का असली कारण और तार्किक आधार क्या है।`,
            'आम गलतफहमियों से बचकर सही निर्णय कैसे लें।',
            'दैनिक जीवन में तुरंत लागू करने योग्य सरल और सटीक निष्कर्ष।',
          ]
        : lang === 'hinglish'
          ? [
              `${coreTopic} ke peeche ka asli logic aur real impact kya hota hai.`,
              'Common myths aur galtiyon se bachkar sahi step kaise choose karein.',
              'Practical takeaway jo aap aaj se hi apni life me apply kar sakte hain.',
            ]
          : [
              `The real logic and core mechanism behind ${coreTopic}.`,
              'Common misconceptions to avoid so you focus on what truly matters.',
              'Clear, practical takeaways you can apply immediately after watching.',
            ];
    for (const fb of fallbacks) {
      if (bullets.length >= 3) break;
      bullets.push(fb);
    }
  }

  return bullets.slice(0, 4);
}

function buildRelatedKeywords(params: {
  coreTopic: string;
  entities: ExtractedEntity[];
  niche: VisualPresetId;
  lang: SeoLanguageMode;
  existingKeywords?: string[];
}): string[] {
  const { coreTopic, entities, niche, lang, existingKeywords } = params;
  const out: string[] = [];
  const seen = new Set<string>();

  const pushKw = (kw: string) => {
    const clean = stripMarkup(kw).replace(/[।.!?]+$/, '').trim();
    if (clean.length < 4 || clean.length > 56) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };

  if (existingKeywords && existingKeywords.length > 0) {
    existingKeywords.forEach(pushKw);
  }

  const shortTopic = stripMarkup(coreTopic)
    .split(/[\s|—:\-]+/)
    .filter(Boolean)
    .slice(0, 5)
    .join(' ');
  if (shortTopic) {
    pushKw(shortTopic);
    if (lang === 'hindi') {
      pushKw(`${shortTopic} हिंदी में`);
      pushKw(`${shortTopic} का सही अर्थ`);
    } else if (lang === 'hinglish') {
      pushKw(`${shortTopic} in hindi`);
      pushKw(`${shortTopic} explained`);
    } else {
      pushKw(`${shortTopic} explained`);
      pushKw(`${shortTopic} guide`);
    }
  }

  for (const ent of entities.slice(0, 4)) {
    if (out.length >= 7) break;
    if (lang === 'hindi') {
      pushKw(`${ent.display} जानकारी`);
    } else if (lang === 'hinglish') {
      pushKw(`${ent.display} hindi explainer`);
    } else {
      pushKw(`${ent.display} insights`);
    }
  }

  const nicheKeywordPool: Record<VisualPresetId, Record<SeoLanguageMode, string[]>> = {
    vedic_astrology: {
      hindi: ['वैदिक ज्योतिष हिंदी', 'कुंडली भाव विश्लेषण', 'सटीक ज्योतिष उपाय', 'ग्रह गोचर प्रभाव'],
      hinglish: ['vedic astrology in hindi', 'kundali analysis hindi', 'authentic jyotish upay', 'graha gochar effects'],
      english: ['vedic astrology explained', 'kundali house analysis', 'authentic vedic remedies', 'planetary transit guide'],
    },
    finance_facts: {
      hindi: ['पर्सनल फाइनेंस हिंदी', 'स्मार्ट निवेश नियम', 'कंपाउंडिंग गणित', 'पैसे बचाने के तरीके'],
      hinglish: ['personal finance hindi', 'sip compounding math', 'smart money habits', 'investing basics india'],
      english: ['personal finance tips', 'compounding math explained', 'smart money habits', 'wealth building basics'],
    },
    educational: {
      hindi: ['आसान विज्ञान व्याख्या', 'ज्ञानवर्धक हिंदी शॉर्ट्स', 'विजुअल एक्सप्लेनर वीडियो', 'रोचक तथ्य हिंदी'],
      hinglish: ['hindi explainer video', 'how things work hindi', 'science facts in hindi', 'visual learning shorts'],
      english: ['visual explainer video', 'how things work simply', 'clear science breakdown', 'educational shorts'],
    },
    storytelling: {
      hindi: ['प्रेरणादायक हिंदी कहानी', 'जीवन सीख कहानी', 'एनिमेटेड नैतिक कहानी', 'सफलता की कहानी'],
      hinglish: ['inspirational hindi story', 'moral story in hindi', 'animated life lesson', 'short story with twist'],
      english: ['inspiring short story', 'animated moral story', 'meaningful life lesson', 'cinematic storytelling'],
    },
    motivation: {
      hindi: ['मोटिवेशनल वीडियो हिंदी', 'अनुशासन और फोकस', 'सफलता के नियम', 'सकारात्मक सोच'],
      hinglish: ['hindi motivation shorts', 'discipline over motivation', 'focus mindset tips', 'self improvement hindi'],
      english: ['discipline and mindset', 'practical motivation tips', 'deep focus habits', 'self improvement shorts'],
    },
    custom_topic: {
      hindi: ['जानकारीपूर्ण हिंदी वीडियो', 'व्यावहारिक गाइड', 'मुख्य निष्कर्ष', 'शॉर्ट्स एक्सप्लेनर'],
      hinglish: ['hindi explainer shorts', 'practical tips video', 'step by step guide', 'smart insights reels'],
      english: ['practical explainer guide', 'key insights breakdown', 'concise visual video', 'creator tips shorts'],
    },
    general_shorts: {
      hindi: ['दैनिक स्मार्ट आदतें', 'प्रोडक्टिविटी टिप्स हिंदी', 'रोचक जानकारी शॉर्ट्स', 'जीवन उपयोगी बातें'],
      hinglish: ['daily smart habits', 'productivity tips hindi', 'useful life hacks', 'informative reels hindi'],
      english: ['daily smart habits', 'practical productivity tips', 'useful everyday insights', 'informative short video'],
    },
  };

  for (const kw of nicheKeywordPool[niche][lang]) {
    if (out.length >= 8) break;
    pushKw(kw);
  }

  return out.slice(0, 8);
}

function buildStrictLongDescription(params: {
  seoTitle: string;
  coreTopic: string;
  takeaways: string[];
  relatedKeywords: string[];
  brandName?: string;
  websiteCta?: string;
  niche: VisualPresetId;
  lang: SeoLanguageMode;
  existingAiDescription?: string;
}): string {
  const {
    seoTitle,
    coreTopic,
    takeaways,
    relatedKeywords,
    brandName,
    websiteCta,
    lang,
    existingAiDescription,
  } = params;

  const hasBrand = isRealBrandName(brandName);
  const hasCta = isRealWebsiteCta(websiteCta);
  const cleanBrand = hasBrand ? (brandName || '').trim() : '';
  const cleanCta = hasCta ? (websiteCta || '').trim() : '';

  // If AI already provided a genuinely rich 150–300 word structured description, preserve it cleanly
  if (existingAiDescription) {
    const aiDesc = stripMarkup(existingAiDescription);
    const wc = countWords(aiDesc);
    const hasBullets = /[•\-\n]/.test(existingAiDescription) && existingAiDescription.split('\n').length >= 4;
    if (wc >= 145 && wc <= 310 && hasBullets) {
      return existingAiDescription.trim();
    }
  }

  const kwLead = relatedKeywords.slice(0, 3).join(', ');

  // 1. Opening 2-line keyword-rich hook
  const openingHook =
    lang === 'hindi'
      ? `${seoTitle}\nक्या आप ${coreTopic} के बारे में सही, स्पष्ट और तथ्यों पर आधारित जानकारी जानना चाहते हैं? इस छोटे लेकिन गहरे वीडियो में हमने ${kwLead || coreTopic} को बिना किसी भ्रम के सरल और व्यावहारिक भाषा में समझाया है।`
      : lang === 'hinglish'
        ? `${seoTitle}\nKya aap ${coreTopic} ka asli logic, practical impact aur sahi tarika aasan bhasha me samajhna chahte hain? Is crisp visual video me humne ${kwLead || coreTopic} ko bina kisi confusion ya hype ke clear step-by-step points me explain kiya hai.`
        : `${seoTitle}\nWant a clear, logically grounded breakdown of ${coreTopic} without fluff or confusion? In this concise visual guide, we unpack ${kwLead || coreTopic} step by step so you can understand the real mechanics and apply what matters right away.`;

  // 2. Structured 3–4 shot bullet takeaways
  const takeawayHeader =
    lang === 'hindi'
      ? '📌 इस वीडियो में क्या जानेंगे:'
      : lang === 'hinglish'
        ? '📌 Is Video Me Kya Janenge:'
        : '📌 Key Takeaways:';

  const takeawayBlock = [
    takeawayHeader,
    ...takeaways.map((point) => `• ${point}`),
  ].join('\n');

  // 3. Value context + Natural Brand & Link CTA (omitted cleanly if blank/generic)
  const depthParagraph =
    lang === 'hindi'
      ? `हमारा उद्देश्य हर विषय को केवल सतही बातों तक सीमित न रखकर उसके वास्तविक कारण, संतुलित दृष्टिकोण और दैनिक जीवन में उपयोगी परिणामों को सामने लाना है। यदि आपको यह विश्लेषण उपयोगी लगा हो, तो इस वीडियो को अपने परिवार और मित्रों के साथ ज़रूर साझा करें और कमेंट में बताएं कि अगला विषय आप किस पर देखना चाहते हैं।`
      : lang === 'hinglish'
        ? `Hamara focus sirf surface-level baaton par nahi, balki har topic ke peeche ke real logic, balanced pros aur cons, aur practical takeaway ko simple visual storytelling ke saath samjhana hai. Agar aapko yeh breakdown helpful laga ho, toh video ko Save aur Share zaroor karein aur comment me apna agla topic batayein.`
        : `Instead of surface-level filler, this visual breakdown focuses on factual clarity, balanced reasoning, and practical insights you can actually remember and use. If you found this breakdown valuable, save it for later, share it with someone who needs it, and drop your next topic idea in the comments.`;

  let ctaBlock = '';
  if (hasBrand && hasCta) {
    ctaBlock =
      lang === 'hindi'
        ? `🔗 अधिक सटीक जानकारी और मार्गदर्शन के लिए ${cleanBrand} से जुड़ें: ${cleanCta}\n🔔 ऐसे ही स्पष्ट और विश्वसनीय वीडियो के लिए ${cleanBrand} को Subscribe व Follow करना न भूलें।`
        : lang === 'hinglish'
          ? `🔗 Zyada jankari aur updates ke liye ${cleanBrand} par visit karein: ${cleanCta}\n🔔 Aise hi logical aur high-value videos ke liye ${cleanBrand} ko Subscribe aur Follow zaroor karein.`
          : `🔗 Explore more resources and updates from ${cleanBrand}: ${cleanCta}\n🔔 Subscribe and follow ${cleanBrand} for clear, research-backed visual explainers.`;
  } else if (hasBrand) {
    ctaBlock =
      lang === 'hindi'
        ? `🔔 ऐसे ही स्पष्ट, तार्किक और उपयोगी वीडियो के लिए ${cleanBrand} को Subscribe और Follow ज़रूर करें।`
        : lang === 'hinglish'
          ? `🔔 Aise hi crisp, logical aur useful videos ke liye ${cleanBrand} ko Subscribe aur Follow zaroor karein.`
          : `🔔 Subscribe and follow ${cleanBrand} for more crisp, practical visual explainers.`;
  } else if (hasCta) {
    ctaBlock =
      lang === 'hindi'
        ? `🔗 अधिक जानकारी के लिए देखें: ${cleanCta}`
        : lang === 'hinglish'
          ? `🔗 Zyada jankari ke liye dekhein: ${cleanCta}`
          : `🔗 Explore more here: ${cleanCta}`;
  }

  // 4. Related Searches / Keywords (5–8 natural search phrases)
  const relatedBlock = `🔍 Related Searches / Keywords:\n${relatedKeywords.join(' | ')}`;

  const sections = [openingHook, takeawayBlock, depthParagraph, ctaBlock, relatedBlock].filter(Boolean);
  let assembled = sections.join('\n\n');

  // Word-count safeguard: guarantee 150–300 words cleanly
  const wc = countWords(assembled);
  if (wc < 150) {
    const padNote =
      lang === 'hindi'
        ? `इस वीडियो में प्रस्तुत प्रत्येक बिंदु को क्रमबद्ध ढंग से तैयार किया गया है ताकि कम समय में भी आपको ${coreTopic} की संपूर्ण और प्रामाणिक समझ मिल सके। आगे के सभी नए विजुअल एक्सप्लेनर और गहन विश्लेषण समय पर पाने के लिए नोटिफिकेशन ऑन रखें।`
        : lang === 'hinglish'
          ? `Is video ka har shot is tarah structure kiya gaya hai ki kam samay me bhi aapko ${coreTopic} ki poori, accurate aur actionable samajh mil sake. Aane wale naye visual explainers aur deep breakdowns miss na karne ke liye bell icon aur follow button zaroor press karein.`
          : `Every shot in this video is structured to give you a complete, accurate, and actionable understanding of ${coreTopic} in under a minute. Turn on notifications so you never miss upcoming visual breakdowns, myth-busting explainers, and step-by-step guides.`;
    const withPad = [openingHook, takeawayBlock, depthParagraph, padNote, ctaBlock, relatedBlock]
      .filter(Boolean)
      .join('\n\n');
    if (countWords(withPad) <= 300) {
      assembled = withPad;
    }
  } else if (wc > 300) {
    // Trim cleanly by omitting the optional depth paragraph if script takeaways were long
    const tighter = [openingHook, takeawayBlock, ctaBlock, relatedBlock].filter(Boolean).join('\n\n');
    if (countWords(tighter) >= 150) {
      assembled = tighter;
    }
  }

  return assembled;
}

function buildTargetedHashtags(params: {
  niche: VisualPresetId;
  lang: SeoLanguageMode;
  entities: ExtractedEntity[];
  brandName?: string;
  existingAiHashtags?: string[];
}): string[] {
  const { niche, lang, entities, brandName, existingAiHashtags } = params;
  const finalTags: string[] = [];
  const seen = new Set<string>();

  const pushTag = (raw: string) => {
    const clean = raw
      .trim()
      .replace(/^#+/, '')
      .replace(/[^\p{L}\p{N}\u0900-\u097F_]+/gu, '');
    if (clean.length < 3 || clean.length > 28) return;
    const tag = `#${clean}`;
    const key = tag.toLowerCase();
    if (seen.has(key)) return;
    // Never allow random astrology hashtags on non-vedic topics
    if (
      niche !== 'vedic_astrology' &&
      /(astrology|jyotish|kundali|kundli|vastu|rashifal|shani|ज्योतिष|कुंडली)/i.test(key)
    ) {
      return;
    }
    seen.add(key);
    finalTags.push(tag);
  };

  // 1. 3 Broad Niche Tags
  for (const nt of getBroadNicheTags(niche, lang).slice(0, 3)) {
    pushTag(nt);
  }

  // 2. 4–6 Exact Script / Entity Tags (prefer AI-provided topic tags if non-generic, then extracted script entities)
  const formatSet = new Set(['#youtubeshorts', '#instagramreels', '#facebookreels', '#shorts', '#reels', '#viral', '#trending', '#fyp']);
  if (existingAiHashtags && existingAiHashtags.length > 0) {
    for (const h of existingAiHashtags) {
      if (finalTags.length >= 8) break;
      const lowerH = h.trim().toLowerCase();
      if (formatSet.has(lowerH)) continue;
      pushTag(h);
    }
  }
  for (const ent of entities) {
    if (finalTags.length >= 9) break;
    pushTag(ent.tag);
  }

  // 3. 2–3 Format & Brand Tags
  const formatTags = ['#YouTubeShorts', '#InstagramReels', '#FacebookReels'];
  if (isRealBrandName(brandName)) {
    const cleanBrandSlug = (brandName || '')
      .replace(/[^\p{L}\p{N}\u0900-\u097F]+/gu, '')
      .slice(0, 22);
    if (cleanBrandSlug.length >= 3) {
      pushTag(`#${cleanBrandSlug}`);
    }
  }
  for (const ft of formatTags) {
    if (finalTags.length >= 12) break;
    pushTag(ft);
  }

  // Ensure minimum 8 targeted tags without adding random filler
  if (finalTags.length < 8) {
    const langTag = lang === 'hindi' ? '#HindiExplainer' : lang === 'hinglish' ? '#HinglishShorts' : '#ExplainerVideo';
    pushTag(langTag);
    pushTag('#ShortFormContent');
    pushTag('#VisualStorytelling');
  }

  return finalTags.slice(0, 12);
}

export function generateViralSocialSeoPack(params: {
  storyboard: NormalizedStoryboardDoc;
  brand: CreatorBrandProfile;
  topicHint?: string;
}): ViralSocialSeoPack {
  const { storyboard, brand, topicHint } = params;

  const firstCaption = stripMarkup(storyboard.scenes?.[0]?.caption || '');
  const rawTopic = stripMarkup(topicHint || storyboard.title || firstCaption || 'Creator Video');
  const coreTopic =
    rawTopic.length >= 4 && !/^(untitled|video|short|reel|omniflow)$/i.test(rawTopic)
      ? rawTopic
      : firstCaption || 'Smart Visual Explainer';

  const allSceneText = [
    coreTopic,
    storyboard.title || '',
    storyboard.narration || '',
    ...(storyboard.scenes || []).map((s) => `${s.kicker || ''} ${s.caption || ''} ${s.narration || ''}`),
  ].join(' ');

  const lang = detectSeoLanguage(storyboard, brand, allSceneText);
  const niche = detectEffectiveNiche(storyboard, brand, allSceneText);
  const entities = extractTopicEntities(coreTopic, allSceneText, lang);

  const effectiveBrandName = isRealBrandName(brand.brandName)
    ? brand.brandName
    : isRealBrandName(storyboard.brand?.name)
      ? storyboard.brand.name
      : '';
  const effectiveWebsiteCta = isRealWebsiteCta(brand.websiteCta)
    ? brand.websiteCta
    : isRealWebsiteCta(storyboard.brand?.cta)
      ? storyboard.brand.cta
      : '';

  const aiSeo = storyboard.seo;
  const title = buildStrictSeoTitle({
    coreTopic,
    firstHook: firstCaption,
    niche,
    lang,
    existingAiTitle: aiSeo?.title,
  });

  const takeaways = buildShotTakeaways(storyboard, coreTopic, lang);
  const relatedKeywords = buildRelatedKeywords({
    coreTopic,
    entities,
    niche,
    lang,
    existingKeywords: aiSeo?.relatedKeywords,
  });

  const description = buildStrictLongDescription({
    seoTitle: title,
    coreTopic,
    takeaways,
    relatedKeywords,
    brandName: effectiveBrandName,
    websiteCta: effectiveWebsiteCta,
    niche,
    lang,
    existingAiDescription: aiSeo?.description,
  });

  const hashtags = buildTargetedHashtags({
    niche,
    lang,
    entities,
    brandName: effectiveBrandName,
    existingAiHashtags: aiSeo?.hashtags,
  });

  const hashtagsLine = hashtags.join(' ');
  const descriptionAndHashtagsCopyText = `${description}\n\n${hashtagsLine}`;
  const fullCopyText = `${title}\n\n${description}\n\n${hashtagsLine}`;

  const usedAiSeo = Boolean(
    aiSeo?.title &&
      aiSeo.title.trim().length >= 58 &&
      aiSeo.description &&
      countWords(aiSeo.description) >= 145,
  );

  return {
    title,
    description,
    hashtags,
    hashtagsLine,
    relatedKeywords,
    descriptionAndHashtagsCopyText,
    fullCopyText,
    titleCharCount: title.length,
    descriptionWordCount: countWords(description),
    languageMode: lang,
    source: usedAiSeo ? 'storyboard_ai' : 'deterministic_engine',
  };
}

export function toStoryboardSeoMetadata(pack: ViralSocialSeoPack): StoryboardSeoMetadata {
  return {
    title: pack.title,
    description: pack.description,
    hashtags: pack.hashtags,
    relatedKeywords: pack.relatedKeywords,
  };
}
