import type { LanguageCode, Translations } from "./types";
import { english } from "./english";

export type { LanguageCode, Translations };

/** Every language the app offers. Kept tiny so language checks never need the
 *  full dictionaries (which are loaded on demand — see `loadTranslations`). */
export const LANGUAGE_CODES: LanguageCode[] = [
  "English",
  "Hindi",
  "Urdu",
  "Marathi",
  "Tamil",
  "Telugu",
  "Malayalam",
  "Kannada",
  "Bengali",
  "Gujarati",
];

export function isLanguageCode(value: string | null | undefined): value is LanguageCode {
  return !!value && (LANGUAGE_CODES as string[]).includes(value);
}

/**
 * English ships in the main bundle because it is the fallback for every key.
 * The other nine dictionaries are ~400 kB of source combined, so each one is a
 * separate chunk fetched only when that language is actually selected.
 */
type NonEnglishLanguage = Exclude<LanguageCode, "English">;

const loaders: Record<NonEnglishLanguage, () => Promise<Partial<Translations>>> = {
  Hindi: () => import("./lang/hindi").then((m) => m.hindi),
  Urdu: () => import("./lang/urdu").then((m) => m.urdu),
  Marathi: () => import("./lang/marathi").then((m) => m.marathi),
  Tamil: () => import("./lang/tamil").then((m) => m.tamil),
  Telugu: () => import("./lang/telugu").then((m) => m.telugu),
  Malayalam: () => import("./lang/malayalam").then((m) => m.malayalam),
  Kannada: () => import("./lang/kannada").then((m) => m.kannada),
  Bengali: () => import("./lang/bengali").then((m) => m.bengali),
  Gujarati: () => import("./lang/gujarati").then((m) => m.gujarati),
};

export const baseTranslations = english;

export async function loadTranslations(lang: LanguageCode): Promise<Translations> {
  if (lang === "English") return english;
  const overrides = await loaders[lang]();
  // Per-key English fallback: a missing translation can never show a raw key.
  return { ...english, ...overrides };
}
