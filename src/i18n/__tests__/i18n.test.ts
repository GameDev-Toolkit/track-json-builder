import { describe, expect, it } from 'vitest';
import { LANGUAGES, translate } from '../index';
import { ru } from '../locales/ru';
import { en } from '../locales/en';
import { es } from '../locales/es';
import { de } from '../locales/de';
import { fr } from '../locales/fr';

const DICTS = { en, es, de, fr } as const;

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
}

describe('i18n dictionaries', () => {
  it('ships exactly five selectable languages', () => {
    expect(LANGUAGES.map((l) => l.code)).toEqual(['en', 'ru', 'es', 'de', 'fr']);
  });

  it('has no empty translations', () => {
    for (const [lang, dict] of Object.entries(DICTS)) {
      for (const [key, value] of Object.entries(dict)) {
        expect(value.trim(), `${lang}:${key}`).not.toBe('');
      }
      for (const [key, value] of Object.entries(ru)) {
        expect(value.trim(), `ru:${key}`).not.toBe('');
      }
    }
  });

  it('keeps the same interpolation placeholders as the Russian source', () => {
    for (const [lang, dict] of Object.entries(DICTS)) {
      for (const [key, source] of Object.entries(ru)) {
        const target = (dict as Record<string, string>)[key];
        expect(placeholders(target), `${lang}:${key}`).toEqual(placeholders(source));
      }
    }
  });

  it('interpolates parameters in every language', () => {
    for (const { code } of LANGUAGES) {
      const text = translate(code, 'toast.presetLoaded', { name: 'Spa' });
      expect(text).toContain('Spa');
      expect(text).not.toContain('{name}');
    }
  });

  it('does not leak Russian text into the English dictionary', () => {
    for (const [key, value] of Object.entries(en)) {
      expect(/[А-Яа-яЁё]/.test(value), `en:${key} → ${value}`).toBe(false);
    }
  });
});
