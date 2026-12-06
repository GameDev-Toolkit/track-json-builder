import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { ru } from './locales/ru';
import { en } from './locales/en';
import { es } from './locales/es';
import { de } from './locales/de';
import { fr } from './locales/fr';

export type LangCode = 'ru' | 'en' | 'es' | 'de' | 'fr';
/** Every UI string in the app is addressed by one of these keys. */
export type TKey = keyof typeof ru;
export type TParams = Record<string, string | number>;

type Dict = Record<TKey, string>;

export interface LanguageOption {
  code: LangCode;
  /** Name written in the language itself */
  native: string;
  /** Short badge shown in the switcher */
  short: string;
  /** BCP-47 locale used for number/date formatting */
  locale: string;
}

/**
 * The five most widely used interface languages on GitHub.
 * Adding one more is just: a locale file + one entry here.
 */
export const LANGUAGES: LanguageOption[] = [
  { code: 'en', native: 'English', short: 'EN', locale: 'en-US' },
  { code: 'ru', native: 'Русский', short: 'RU', locale: 'ru-RU' },
  { code: 'es', native: 'Español', short: 'ES', locale: 'es-ES' },
  { code: 'de', native: 'Deutsch', short: 'DE', locale: 'de-DE' },
  { code: 'fr', native: 'Français', short: 'FR', locale: 'fr-FR' },
];

const DICTS: Record<LangCode, Dict> = { ru, en, es, de, fr };
const STORAGE_KEY = 'tjb:lang:v1';

/** Module-level copy so non-React code (math/networking) can translate too. */
let activeLang: LangCode = 'ru';

export function isLangCode(value: unknown): value is LangCode {
  return typeof value === 'string' && value in DICTS;
}

export function localeOf(lang: LangCode): string {
  return LANGUAGES.find((l) => l.code === lang)?.locale ?? 'en-US';
}

export function translate(lang: LangCode, key: TKey, params?: TParams): string {
  const dict = DICTS[lang] ?? ru;
  let text: string = dict[key] ?? ru[key] ?? key;
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.split(`{${name}}`).join(String(value));
    }
  }
  return text;
}

/** Translate with the language currently selected in the UI. */
export function t(key: TKey, params?: TParams): string {
  return translate(activeLang, key, params);
}

export function getActiveLang(): LangCode {
  return activeLang;
}

function detectLanguage(): LangCode {
  if (typeof window === 'undefined') return 'ru';
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isLangCode(stored)) return stored;
  } catch {
    /* storage disabled */
  }
  const candidates = [
    ...(navigator.languages ?? []),
    navigator.language ?? '',
  ].map((code) => code.toLowerCase());
  for (const code of candidates) {
    const base = code.split('-')[0];
    if (isLangCode(base)) return base;
  }
  return 'en';
}

export interface I18nContextValue {
  lang: LangCode;
  locale: string;
  setLang: (lang: LangCode) => void;
  t: (key: TKey, params?: TParams) => string;
  /** Locale-aware number formatting, e.g. 5 278 → "5 278" */
  formatNumber: (value: number, digits?: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<LangCode>(() => detectLanguage());

  // Keep the global fallback in sync even before effects run
  activeLang = lang;

  useEffect(() => {
    activeLang = lang;
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* ignore */
    }
  }, [lang]);

  const setLang = useCallback((next: LangCode) => {
    activeLang = next;
    setLangState(next);
  }, []);

  const value = useMemo<I18nContextValue>(() => {
    const locale = localeOf(lang);
    return {
      lang,
      locale,
      setLang,
      // Stable identity: reads the active language at call time, so callbacks
      // captured earlier still translate with the freshly selected language.
      t,
      formatNumber: (num, digits = 0) =>
        num.toLocaleString(locale, {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        }),
    };
  }, [lang, setLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n() must be used inside <I18nProvider>');
  }
  return ctx;
}
