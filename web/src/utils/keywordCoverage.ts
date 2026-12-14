import { LANGUAGE_BY_COUNTRY } from "../components/keywords/storefronts";

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function stemWord(w: string): string {
  if (w.length > 3 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 3 && /(s|x|z|ch|sh)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 2 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

export function createKeywordCoverage(keywordFields: Record<string, string>, indexedText: Record<string, string>) {
  const poolWordsCache = new Map<string, Set<string>>();

  const resolveLocale = (country: string): string | null => {
    const lang = LANGUAGE_BY_COUNTRY[country] ?? "en";
    const exact = `${lang}-${country.toUpperCase()}`;

    if (keywordFields[exact] != null) return exact;
    const prefix = `${lang}-`;
    return Object.keys(keywordFields).find((l) => l.startsWith(prefix)) ?? null;
  };

  const poolWordsForLocale = (locale: string): Set<string> => {
    let words = poolWordsCache.get(locale);

    if (!words) {
      words = new Set(tokenize(indexedText[locale] ?? keywordFields[locale] ?? "").map(stemWord));
      poolWordsCache.set(locale, words);
    }

    return words;
  };

  const isCovered = (term: string, country: string): boolean => {
    const locale = resolveLocale(country);

    if (!locale) return false;

    const poolWords = poolWordsForLocale(locale);

    if (poolWords.size === 0) return false;

    const words = tokenize(term);
    return words.length > 0 && words.every((w) => poolWords.has(stemWord(w)));
  };

  return { resolveLocale, isCovered };
}
