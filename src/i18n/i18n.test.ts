import { describe, expect, it } from "vitest";
import de from "./locales/de";
import en from "./locales/en";
import fr from "./locales/fr";
import ja from "./locales/ja";
import pt from "./locales/pt";
import zh from "./locales/zh";
import {
  DEFAULT_LOCALE_DICT,
  LOCALE_OPTIONS,
  normalizeLocale,
  type Locale,
  type TranslationDict,
} from "./translations";

const ALL_DICTS: Record<Locale, TranslationDict> = {
  es: DEFAULT_LOCALE_DICT,
  en,
  fr,
  de,
  pt,
  ja,
  zh,
};

function collectKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...collectKeys(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe("i18n translations", () => {
  it("todos los 7 idiomas tienen las mismas claves y ningún texto vacío", () => {
    const baseKeys = collectKeys(DEFAULT_LOCALE_DICT as unknown as Record<string, unknown>);
    expect(LOCALE_OPTIONS).toHaveLength(7);

    for (const opt of LOCALE_OPTIONS) {
      const dict = ALL_DICTS[opt.code] as unknown as Record<string, unknown>;
      const keys = collectKeys(dict);
      expect(keys).toEqual(baseKeys);
      for (const path of keys) {
        const value = path
          .split(".")
          .reduce<unknown>((acc, part) => (acc as Record<string, unknown>)[part], dict);
        expect(typeof value).toBe("string");
        expect((value as string).trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("normalizeLocale resuelve códigos regionales y usa español por defecto", () => {
    expect(normalizeLocale("en-US")).toBe("en");
    expect(normalizeLocale("fr-CA")).toBe("fr");
    expect(normalizeLocale("de-DE")).toBe("de");
    expect(normalizeLocale("pt-BR")).toBe("pt");
    expect(normalizeLocale("ja-JP")).toBe("ja");
    expect(normalizeLocale("zh-CN")).toBe("zh");
    expect(normalizeLocale("es-ES")).toBe("es");
    expect(normalizeLocale("xx-YY")).toBe("es");
    expect(normalizeLocale("")).toBe("es");
  });
});
