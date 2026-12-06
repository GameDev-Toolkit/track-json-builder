import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { STORAGE_KEYS, readText, writeText } from '../lib/storage';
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

/** Product default for the first render, before any user choice exists. */
export const DEFAULT_LANGUAGE: LangCode = 'en';

/** Module-level copy so non-React code (math/networking) can translate too. */
let activeLang: LangCode = DEFAULT_LANGUAGE;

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

/**
 * Resolves the language used for the very first render.
 *
 * The product ships English-first on purpose: a shared builder link should open
 * in one predictable language instead of mirroring whatever locale the browser
 * happens to report. A previous explicit choice always wins.
 */
function resolveInitialLanguage(): LangCode {
  const stored = readText(STORAGE_KEYS.language);
  return isLangCode(stored) ? stored : DEFAULT_LANGUAGE;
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
  const [lang, setLangState] = useState<LangCode>(() => resolveInitialLanguage());

  // Keep the global fallback in sync even before effects run
  activeLang = lang;

  useEffect(() => {
    activeLang = lang;
    document.documentElement.lang = lang;
    writeText(STORAGE_KEYS.language, lang);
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
