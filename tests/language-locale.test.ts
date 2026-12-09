/**
 * Regression guards for the v6.5 localization repair.
 *
 * Verifies the document `lang` attribute mapping and that every non-English
 * dictionary still resolves every key through the English fallback. This does
 * not verify translation quality — human review is still required.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { LANGUAGE_TAGS, isRTLLanguage, languageTag } from "../client/src/i18n/locale";
import {
  LANGUAGE_CODES,
  baseTranslations,
  loadTranslations,
} from "../client/src/i18n/translations";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf-8");

const rawLoaders: Record<string, () => Promise<Record<string, unknown>>> = {
  Hindi: () => import("../client/src/i18n/lang/hindi").then((m) => m.hindi),
  Urdu: () => import("../client/src/i18n/lang/urdu").then((m) => m.urdu),
  Marathi: () => import("../client/src/i18n/lang/marathi").then((m) => m.marathi),
  Tamil: () => import("../client/src/i18n/lang/tamil").then((m) => m.tamil),
  Telugu: () => import("../client/src/i18n/lang/telugu").then((m) => m.telugu),
  Malayalam: () => import("../client/src/i18n/lang/malayalam").then((m) => m.malayalam),
  Kannada: () => import("../client/src/i18n/lang/kannada").then((m) => m.kannada),
  Bengali: () => import("../client/src/i18n/lang/bengali").then((m) => m.bengali),
  Gujarati: () => import("../client/src/i18n/lang/gujarati").then((m) => m.gujarati),
};

test("every UI language has a unique two-letter BCP-47 tag", () => {
  for (const language of LANGUAGE_CODES) {
    assert.ok(LANGUAGE_TAGS[language], `missing tag for ${language}`);
    assert.match(LANGUAGE_TAGS[language], /^[a-z]{2}$/);
    assert.equal(languageTag(language), LANGUAGE_TAGS[language]);
  }
  assert.equal(
    new Set(Object.values(LANGUAGE_TAGS)).size,
    LANGUAGE_CODES.length,
    "language tags must be unique",
  );
});

test("only Urdu is right-to-left", () => {
  for (const language of LANGUAGE_CODES) {
    assert.equal(isRTLLanguage(language), language === "Urdu", language);
  }
});

test("the document lang attribute uses the selected language tag", () => {
  const source = read("client/src/i18n/LanguageContext.tsx");

  assert.match(source, /document\.documentElement\.lang = languageTag\(language\)/);
  assert.doesNotMatch(source, /document\.documentElement\.lang = isUrdu \? "ur" : "en"/);
  assert.match(source, /isRTLLanguage\(language\)/);
});

test("non-English dictionaries resolve every English key via fallback", async () => {
  const englishKeys = Object.keys(baseTranslations);

  for (const language of LANGUAGE_CODES) {
    if (language === "English") continue;
    const dictionary = await loadTranslations(language);
    for (const key of englishKeys) {
      const value = dictionary[key as keyof typeof dictionary];
      assert.equal(typeof value, "string", `${language} did not resolve ${key}`);
      assert.ok(String(value).length > 0, `${language} resolved ${key} to an empty string`);
    }
  }
});

test("shipped dictionaries contain no keys that are unknown to English", async () => {
  const englishKeys = new Set(Object.keys(baseTranslations));

  for (const [language, load] of Object.entries(rawLoaders)) {
    const dictionary = await load();
    for (const key of Object.keys(dictionary)) {
      assert.ok(englishKeys.has(key), `${language} contains unknown key ${key}`);
    }
  }
});
