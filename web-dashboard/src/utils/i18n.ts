// Dashboard language. The English text is the key: tx('Save') shows "Tallenna"
// in Finnish and falls back to the English text when a translation is missing.
// Values go in braces: tx('Removed {count} participants.', { count }).
// The whole page is redrawn when the language changes (LanguageBoundary), so
// tx() can be called anywhere during render.

import { fi } from '@/i18n/fi';
import { setDisplayLocale } from '@/utils/format';

export type Language = 'en' | 'fi';

export const LANGUAGES: { value: Language; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'fi', label: 'Suomi' },
];

const DICTIONARIES: Record<Language, Record<string, string>> = { en: {}, fi };
const LOCALES: Record<Language, string> = { en: 'en-GB', fi: 'fi-FI' };

let current: Language = 'en';
const listeners = new Set<() => void>();

export function isLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'fi';
}

export function getLanguage(): Language {
  return current;
}

export function setLanguage(next: Language) {
  if (next === current) return;
  current = next;
  setDisplayLocale(LOCALES[next]);
  if (typeof document !== 'undefined') document.documentElement.lang = next;
  listeners.forEach((listener) => listener());
}

export function subscribeLanguage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Number formatting that follows the language (1 950 in Finnish, 1,950 in English). */
export function formatNumber(value: number): string {
  return new Intl.NumberFormat(LOCALES[current]).format(value);
}

function fill(template: string, vars: Record<string, unknown>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match));
}

interface Pattern {
  re: RegExp;
  names: string[];
  translation: string;
}
const patternCache = new Map<Language, Pattern[]>();

// Keys with {values}, as patterns. Lets tx() translate text that was already
// put together in English, such as "Next: Send a survey to 3 selected" from
// utils that must stay free of imports (scripts/tests load them directly).
function patternsFor(language: Language): Pattern[] {
  let list = patternCache.get(language);
  if (list) return list;
  list = Object.entries(DICTIONARIES[language])
    .filter(([key]) => /\{\w+\}/.test(key))
    .sort(([a], [b]) => b.replace(/\{\w+\}/g, '').length - a.replace(/\{\w+\}/g, '').length)
    .map(([key, translation]) => {
      const names: string[] = [];
      const source = key
        .split(/(\{\w+\})/)
        .map((part) => {
          const name = /^\{(\w+)\}$/.exec(part)?.[1];
          if (!name) return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          names.push(name);
          // A value never spans the · that joins parts, so each part matches its own key.
          return '([^·]+?)';
        })
        .join('');
      return { re: new RegExp(`^${source}$`), names, translation };
    });
  patternCache.set(language, list);
  return list;
}

function translate(text: string, depth: number): string {
  const dictionary = DICTIONARIES[current];
  const exact = dictionary[text];
  if (exact !== undefined) return exact;
  if (current === 'en' || depth > 2 || !/[A-Za-z]/.test(text)) return text;
  // "Every day · 14 days · At 07:00": each part has its own key.
  if (text.includes(' · ')) return text.split(' · ').map((part) => translate(part, depth)).join(' · ');
  for (const pattern of patternsFor(current)) {
    const match = pattern.re.exec(text);
    if (!match) continue;
    const vars: Record<string, string> = {};
    pattern.names.forEach((name, i) => {
      vars[name] = translate(match[i + 1], depth + 1);
    });
    return fill(pattern.translation, vars);
  }
  return text;
}

export function tx(text: string, vars?: Record<string, unknown>): string {
  if (!vars) return translate(text, 0);
  return fill(DICTIONARIES[current][text] ?? text, vars);
}

/** Picks the singular or plural form, then translates it: txn(n, '{n} answer', '{n} answers'). */
export function txn(count: number, one: string, many: string, vars?: Record<string, unknown>): string {
  return tx(count === 1 ? one : many, { n: count, ...vars });
}
