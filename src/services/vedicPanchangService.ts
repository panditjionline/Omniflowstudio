import { StoryboardSceneItem } from './mp4DirectorService';

export interface VedicRashiMeta {
  index: number;
  hi: string;
  en: string;
  elementHi: string;
  lordHi: string;
}

export const TWELVE_RASHI_LIST: readonly VedicRashiMeta[] = [
  { index: 0, hi: 'मेष', en: 'Aries', elementHi: 'अग्नि', lordHi: 'मंगल' },
  { index: 1, hi: 'वृषभ', en: 'Taurus', elementHi: 'पृथ्वी', lordHi: 'शुक्र' },
  { index: 2, hi: 'मिथुन', en: 'Gemini', elementHi: 'वायु', lordHi: 'बुध' },
  { index: 3, hi: 'कर्क', en: 'Cancer', elementHi: 'जल', lordHi: 'चन्द्र' },
  { index: 4, hi: 'सिंह', en: 'Leo', elementHi: 'अग्नि', lordHi: 'सूर्य' },
  { index: 5, hi: 'कन्या', en: 'Virgo', elementHi: 'पृथ्वी', lordHi: 'बुध' },
  { index: 6, hi: 'तुला', en: 'Libra', elementHi: 'वायु', lordHi: 'शुक्र' },
  { index: 7, hi: 'वृश्चिक', en: 'Scorpio', elementHi: 'जल', lordHi: 'मंगल' },
  { index: 8, hi: 'धनु', en: 'Sagittarius', elementHi: 'अग्नि', lordHi: 'बृहस्पति' },
  { index: 9, hi: 'मकर', en: 'Capricorn', elementHi: 'पृथ्वी', lordHi: 'शनि' },
  { index: 10, hi: 'कुम्भ', en: 'Aquarius', elementHi: 'वायु', lordHi: 'शनि' },
  { index: 11, hi: 'मीन', en: 'Pisces', elementHi: 'जल', lordHi: 'बृहस्पति' },
] as const;

const VAAR_LIST = [
  { hi: 'रविवार', en: 'Sunday', rahuKaal: '04:30 PM – 06:00 PM' },
  { hi: 'सोमवार', en: 'Monday', rahuKaal: '07:30 AM – 09:00 AM' },
  { hi: 'मंगलवार', en: 'Tuesday', rahuKaal: '03:00 PM – 04:30 PM' },
  { hi: 'बुधवार', en: 'Wednesday', rahuKaal: '12:00 PM – 01:30 PM' },
  { hi: 'गुरुवार', en: 'Thursday', rahuKaal: '01:30 PM – 03:00 PM' },
  { hi: 'शुक्रवार', en: 'Friday', rahuKaal: '10:30 AM – 12:00 PM' },
  { hi: 'शनिवार', en: 'Saturday', rahuKaal: '09:00 AM – 10:30 AM' },
] as const;

const TITHI_NAMES_HI = [
  'प्रतिपदा',
  'द्वितीया',
  'तृतीया',
  'चतुर्थी',
  'पंचमी',
  'षष्ठी',
  'सप्तमी',
  'अष्टमी',
  'नवमी',
  'दशमी',
  'एकादशी',
  'द्वादशी',
  'त्रयोदशी',
  'चतुर्दशी',
  'पूर्णिमा',
  'प्रतिपदा',
  'द्वितीया',
  'तृतीया',
  'चतुर्थी',
  'पंचमी',
  'षष्ठी',
  'सप्तमी',
  'अष्टमी',
  'नवमी',
  'दशमी',
  'एकादशी',
  'द्वादशी',
  'त्रयोदशी',
  'चतुर्दशी',
  'अमावस्या',
] as const;

const TITHI_NAMES_EN = [
  'Pratipada',
  'Dwitiya',
  'Tritiya',
  'Chaturthi',
  'Panchami',
  'Shashthi',
  'Saptami',
  'Ashtami',
  'Navami',
  'Dashami',
  'Ekadashi',
  'Dwadashi',
  'Trayodashi',
  'Chaturdashi',
  'Purnima',
  'Pratipada',
  'Dwitiya',
  'Tritiya',
  'Chaturthi',
  'Panchami',
  'Shashthi',
  'Saptami',
  'Ashtami',
  'Navami',
  'Dashami',
  'Ekadashi',
  'Dwadashi',
  'Trayodashi',
  'Chaturdashi',
  'Amavasya',
] as const;

const NAKSHATRA_HI = [
  'अश्विनी', 'भरणी', 'कृत्तिका', 'रोहिणी', 'मृगशिरा', 'आर्द्रा',
  'पुनर्वसु', 'पुष्य', 'आश्लेषा', 'मघा', 'पूर्वा फाल्गुनी', 'उत्तरा फाल्गुनी',
  'हस्त', 'चित्रा', 'स्वाति', 'विशाखा', 'अनुराधा', 'ज्येष्ठा',
  'मूल', 'पूर्वाषाढ़ा', 'उत्तराषाढ़ा', 'श्रवण', 'धनिष्ठा', 'शतभिषा',
  'पूर्व भाद्रपद', 'उत्तर भाद्रपद', 'रेवती',
] as const;

const NAKSHATRA_EN = [
  'Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra',
  'Punarvasu', 'Pushya', 'Ashlesha', 'Magha', 'Purva Phalguni', 'Uttara Phalguni',
  'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha',
  'Mula', 'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha',
  'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati',
] as const;

const YOGA_HI = [
  'विष्कुम्भ', 'प्रीति', 'आयुष्मान', 'सौभाग्य', 'शोभन', 'अतिगण्ड', 'सुकर्मा', 'धृति', 'शूल',
  'गण्ड', 'वृद्धि', 'ध्रुव', 'व्याघात', 'हर्षण', 'वज्र', 'सिद्धि', 'व्यतीपात', 'वरीयान',
  'परिघ', 'शिव', 'सिद्ध', 'साध्य', 'शुभ', 'शुक्ल', 'ब्रह्म', 'इन्द्र', 'वैधृति',
] as const;

const YOGA_EN = [
  'Vishkambha', 'Priti', 'Ayushman', 'Saubhagya', 'Shobhana', 'Atiganda', 'Sukarma', 'Dhriti', 'Shula',
  'Ganda', 'Vriddhi', 'Dhruva', 'Vyaghata', 'Harshana', 'Vajra', 'Siddhi', 'Vyatipata', 'Variyana',
  'Parigha', 'Shiva', 'Siddha', 'Sadhya', 'Shubha', 'Shukla', 'Brahma', 'Indra', 'Vaidhriti',
] as const;

export interface VedicPanchangSnapshot {
  isoDate: string;
  dateLabelHi: string;
  dateLabelEn: string;
  vaarHi: string;
  vaarEn: string;
  pakshaHi: string;
  pakshaEn: string;
  tithiHi: string;
  tithiEn: string;
  nakshatraHi: string;
  nakshatraEn: string;
  yogaHi: string;
  yogaEn: string;
  moonRashiHi: string;
  moonRashiEn: string;
  sunRashiHi: string;
  sunRashiEn: string;
  rahuKaal: string;
  abhijitMuhurat: string;
}

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * 100% Offline Deterministic Lahiri Ayanamsa Astronomical Panchang Calculator.
 * Computes Sun & Moon sidereal longitudes (Chitrapaksha / Lahiri Ayanamsa) using Meeus
 * astronomical series — zero external API calls, works completely offline on mobile & desktop.
 */
export function computeLiveVedicPanchang(dateInput?: Date): VedicPanchangSnapshot {
  const d = dateInput ? new Date(dateInput.getTime()) : new Date();
  // Julian Day (UTC)
  const jd = d.getTime() / 86_400_000 + 2440587.5;
  const T = (jd - 2451545.0) / 36525.0;

  // Tropical Solar Longitude (Meeus Ch. 25)
  const L0 = normalizeDeg(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  const M = normalizeDeg(357.52911 + 35999.05029 * T - 0.0001537 * T * T);
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(toRad(M)) +
    (0.019993 - 0.000101 * T) * Math.sin(toRad(2 * M)) +
    0.000289 * Math.sin(toRad(3 * M));
  const sunTropical = normalizeDeg(L0 + C);

  // Tropical Lunar Longitude (Meeus simplified high-accuracy periodic terms)
  const Lm = normalizeDeg(218.3164477 + 481267.88123421 * T);
  const Dm = normalizeDeg(297.8501921 + 445267.1114034 * T);
  const Ms = normalizeDeg(357.5291092 + 35999.0502909 * T);
  const Mm = normalizeDeg(134.9633964 + 477198.8675055 * T);
  const F = normalizeDeg(93.272095 + 483202.0175233 * T);

  const moonCorr =
    6.288774 * Math.sin(toRad(Mm)) +
    1.274027 * Math.sin(toRad(2 * Dm - Mm)) +
    0.658314 * Math.sin(toRad(2 * Dm)) +
    0.213618 * Math.sin(toRad(2 * Mm)) -
    0.185116 * Math.sin(toRad(Ms)) -
    0.114332 * Math.sin(toRad(2 * F)) +
    0.058793 * Math.sin(toRad(2 * Dm - 2 * Mm)) +
    0.057066 * Math.sin(toRad(2 * Dm - Ms - Mm)) +
    0.053322 * Math.sin(toRad(2 * Dm + Mm));

  const moonTropical = normalizeDeg(Lm + moonCorr);

  // Chitrapaksha / Lahiri Ayanamsa (~23.85° at J2000 + 50.29"/year precession)
  const yearsSince2000 = (jd - 2451545.0) / 365.25;
  const lahiriAyanamsa = 23.853056 + yearsSince2000 * 0.013969713;

  const sunSidereal = normalizeDeg(sunTropical - lahiriAyanamsa);
  const moonSidereal = normalizeDeg(moonTropical - lahiriAyanamsa);

  // Tithi (12° elongation steps from New Moon)
  const elongation = normalizeDeg(moonSidereal - sunSidereal);
  const tithiIdx = Math.min(29, Math.max(0, Math.floor(elongation / 12)));
  const isShukla = tithiIdx < 15;

  // Nakshatra (13°20' = 360/27 steps of Sidereal Moon)
  const nakshatraIdx = Math.min(26, Math.max(0, Math.floor(moonSidereal / (360 / 27))));

  // Yoga ((Sun + Moon) / (360/27))
  const yogaAngle = normalizeDeg(sunSidereal + moonSidereal);
  const yogaIdx = Math.min(26, Math.max(0, Math.floor(yogaAngle / (360 / 27))));

  // Moon & Sun Rashi (30° sidereal signs)
  const moonRashiIdx = Math.min(11, Math.max(0, Math.floor(moonSidereal / 30)));
  const sunRashiIdx = Math.min(11, Math.max(0, Math.floor(sunSidereal / 30)));

  const vaar = VAAR_LIST[d.getDay()] || VAAR_LIST[0];

  const dateLabelHi = d.toLocaleDateString('hi-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const dateLabelEn = d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return {
    isoDate: d.toISOString().slice(0, 10),
    dateLabelHi,
    dateLabelEn,
    vaarHi: vaar.hi,
    vaarEn: vaar.en,
    pakshaHi: isShukla ? 'शुक्ल पक्ष' : 'कृष्ण पक्ष',
    pakshaEn: isShukla ? 'Shukla Paksha' : 'Krishna Paksha',
    tithiHi: TITHI_NAMES_HI[tithiIdx],
    tithiEn: TITHI_NAMES_EN[tithiIdx],
    nakshatraHi: NAKSHATRA_HI[nakshatraIdx],
    nakshatraEn: NAKSHATRA_EN[nakshatraIdx],
    yogaHi: YOGA_HI[yogaIdx],
    yogaEn: YOGA_EN[yogaIdx],
    moonRashiHi: TWELVE_RASHI_LIST[moonRashiIdx].hi,
    moonRashiEn: TWELVE_RASHI_LIST[moonRashiIdx].en,
    sunRashiHi: TWELVE_RASHI_LIST[sunRashiIdx].hi,
    sunRashiEn: TWELVE_RASHI_LIST[sunRashiIdx].en,
    rahuKaal: vaar.rahuKaal,
    abhijitMuhurat: '11:52 AM – 12:44 PM',
  };
}

/**
 * Generates a ready-to-render Panchang / Gochar Storyboard shot using our 1-2-3 bullet card layout.
 */
export function buildPanchangStoryboardShot(
  panchang: VedicPanchangSnapshot,
  isHindi: boolean,
): StoryboardSceneItem {
  if (isHindi) {
    const narration = `आज ${panchang.vaarHi}, ${panchang.pakshaHi} ${panchang.tithiHi} तिथि है। चन्द्रमा ${panchang.moonRashiHi} राशि व ${panchang.nakshatraHi} नक्षत्र में हैं। आज ${panchang.yogaHi} योग और राहुकाल ${panchang.rahuKaal} रहेगा।`;
    return {
      scene_type: 'kundali_zoom',
      camera_move: 'zoom_in',
      duration_sec: 5.5,
      durationSec: 5.5,
      kicker: `आज का पंचांग • ${panchang.dateLabelHi}`,
      title: `आज का पंचांग • ${panchang.vaarHi}`,
      caption: `${panchang.pakshaHi} ${panchang.tithiHi} • ${panchang.nakshatraHi} नक्षत्र`,
      narration,
      elevenlabs_script: narration,
      houses: [1, 4, 7, 10],
      accent_keyword: 'guru',
      visual: 'kundali_zoom',
      slices: [],
      layoutMode: 'bullet_list_123',
      imagePrompt:
        'Sacred Vedic temple sunrise backdrop with golden mandala astrolabe, warm saffron amber volumetric glow, ultra clean minimal editorial frame, no text',
    };
  }

  const narration = `Today is ${panchang.vaarEn}, ${panchang.pakshaEn} ${panchang.tithiEn}. Moon transits ${panchang.moonRashiEn} in ${panchang.nakshatraEn} Nakshatra. ${panchang.yogaEn} Yoga active with Rahu Kaal ${panchang.rahuKaal}.`;
  return {
    scene_type: 'kundali_zoom',
    camera_move: 'zoom_in',
    duration_sec: 5.5,
    durationSec: 5.5,
    kicker: `LIVE PANCHANG • ${panchang.dateLabelEn}`,
    title: `Live Panchang • ${panchang.vaarEn}`,
    caption: `${panchang.pakshaEn} ${panchang.tithiEn} • ${panchang.nakshatraEn}`,
    narration,
    elevenlabs_script: narration,
    houses: [1, 4, 7, 10],
    accent_keyword: 'guru',
    visual: 'kundali_zoom',
    slices: [],
    layoutMode: 'bullet_list_123',
    imagePrompt:
      'Sacred Vedic temple sunrise backdrop with golden mandala astrolabe, warm saffron amber volumetric glow, ultra clean minimal editorial frame, no text',
  };
}

export function buildPanchangTickerString(
  panchang: VedicPanchangSnapshot,
  isHindi: boolean,
): string {
  if (isHindi) {
    return `आज का पंचांग (${panchang.dateLabelHi}) • ${panchang.vaarHi} • ${panchang.pakshaHi} ${panchang.tithiHi} • नक्षत्र: ${panchang.nakshatraHi} • योग: ${panchang.yogaHi} • चन्द्र राशि: ${panchang.moonRashiHi} • राहुकाल: ${panchang.rahuKaal}`;
  }
  return `PANCHANG (${panchang.dateLabelEn}) • ${panchang.vaarEn} • ${panchang.pakshaEn} ${panchang.tithiEn} • Nakshatra: ${panchang.nakshatraEn} • Moon: ${panchang.moonRashiEn} • Rahu Kaal: ${panchang.rahuKaal}`;
}
