/**
 * BCP-47 language tags for the UI language names used by TalkEasy.
 *
 * The document `lang` attribute used to be hard-coded to "en" for every
 * non-Urdu language, so assistive technology and browser translation treated
 * Hindi/Tamil/etc. pages as English. Keep the mapping in one pure module so it
 * is testable without a DOM.
 */

import type { LanguageCode } from "./types";

export const LANGUAGE_TAGS: Record<LanguageCode, string> = {
  English: "en",
  Hindi: "hi",
  Urdu: "ur",
  Marathi: "mr",
  Tamil: "ta",
  Telugu: "te",
  Malayalam: "ml",
  Kannada: "kn",
  Bengali: "bn",
  Gujarati: "gu",
};

export function languageTag(language: LanguageCode): string {
  return LANGUAGE_TAGS[language] ?? "en";
}

export function isRTLLanguage(language: LanguageCode): boolean {
  return language === "Urdu";
}
