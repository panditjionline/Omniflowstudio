import { useCallback, useEffect, useState } from 'react';

export type GuideLanguage = 'en' | 'hi';

const GUIDE_LANG_KEY = 'omniflow_guide_lang_v1';
const GUIDE_LANG_EVENT = 'omniflow:guide-lang-change';

export function loadGuideLanguage(): GuideLanguage {
  try {
    const saved = localStorage.getItem(GUIDE_LANG_KEY);
    if (saved === 'hi' || saved === 'en') return saved;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function saveGuideLanguage(lang: GuideLanguage): void {
  try {
    localStorage.setItem(GUIDE_LANG_KEY, lang);
  } catch {
    // ignore storage errors
  }
  try {
    window.dispatchEvent(new CustomEvent<GuideLanguage>(GUIDE_LANG_EVENT, { detail: lang }));
  } catch {
    // ignore event errors
  }
}

export function useGuideLanguage(): [GuideLanguage, (lang: GuideLanguage) => void] {
  const [lang, setLangState] = useState<GuideLanguage>(() => loadGuideLanguage());

  useEffect(() => {
    const onLangChange = (ev: Event) => {
      const custom = ev as CustomEvent<GuideLanguage>;
      if (custom.detail === 'en' || custom.detail === 'hi') {
        setLangState(custom.detail);
      } else {
        setLangState(loadGuideLanguage());
      }
    };
    window.addEventListener(GUIDE_LANG_EVENT, onLangChange);
    return () => window.removeEventListener(GUIDE_LANG_EVENT, onLangChange);
  }, []);

  const setLang = useCallback((next: GuideLanguage) => {
    setLangState(next);
    saveGuideLanguage(next);
  }, []);

  return [lang, setLang];
}
