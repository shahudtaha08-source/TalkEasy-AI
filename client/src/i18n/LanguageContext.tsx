import React, { createContext, useCallback, useContext, useState, useEffect, useMemo, ReactNode } from "react";
import {
  baseTranslations,
  isLanguageCode,
  loadTranslations,
  type LanguageCode,
  type Translations,
} from "./translations";
import { isRTLLanguage, languageTag } from "./locale";
import { useUser, useUpdateUser } from "@/hooks/use-user";

interface LanguageContextType {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: (key: keyof Translations, params?: Record<string, string | number>) => string;
  dir: "ltr" | "rtl";
  isRTL: boolean;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { data: user } = useUser();
  const { mutate: updateUser } = useUpdateUser();

  const [language, setLanguageState] = useState<LanguageCode>(() => {
    const saved = localStorage.getItem("talkeasy_lang");
    return isLanguageCode(saved) ? saved : "English";
  });

  // English is always available; other dictionaries arrive as their own chunk.
  const [dictionary, setDictionary] = useState<Translations>(baseTranslations);

  // Synchronize language with logged in user profile when user data loads
  useEffect(() => {
    if (isLanguageCode(user?.preferredLanguage)) {
      const userLang = user.preferredLanguage;
      if (userLang !== language) {
        setLanguageState(userLang);
        localStorage.setItem("talkeasy_lang", userLang);
      }
    }
  }, [user?.preferredLanguage]);

  // Fetch the dictionary for the active language. Switching languages falls
  // back to English immediately so the UI never shows the previous language
  // while the new chunk downloads.
  useEffect(() => {
    if (language === "English") {
      setDictionary(baseTranslations);
      return;
    }

    let cancelled = false;
    setDictionary(baseTranslations);
    loadTranslations(language).then((dict) => {
      if (!cancelled) setDictionary(dict);
    });

    return () => {
      cancelled = true;
    };
  }, [language]);

  // Manage RTL/LTR document direction and the correct BCP-47 `lang` tag when
  // the language changes. Only Urdu is RTL, but every language has its own tag.
  useEffect(() => {
    const rtl = isRTLLanguage(language);
    document.documentElement.dir = rtl ? "rtl" : "ltr";
    document.documentElement.lang = languageTag(language);
    if (rtl) {
      document.documentElement.classList.add("rtl");
    } else {
      document.documentElement.classList.remove("rtl");
    }
  }, [language]);

  const setLanguage = useCallback(
    (lang: LanguageCode) => {
      setLanguageState(lang);
      localStorage.setItem("talkeasy_lang", lang);

      // Save preference to database if user is logged in
      if (user) {
        updateUser({ preferredLanguage: lang });
      }
    },
    [user, updateUser],
  );

  // Stable identity so consumers that memoise on `t` (e.g. the sidebar's
  // navigation tree) are not rebuilt on every render.
  const t = useCallback(
    (key: keyof Translations, params?: Record<string, string | number>): string => {
      let val = dictionary[key] || baseTranslations[key] || String(key);
      if (params) {
        Object.entries(params).forEach(([k, v]) => {
          val = val.replace(`{${k}}`, String(v));
        });
      }
      return val;
    },
    [dictionary],
  );

  const dir: "ltr" | "rtl" = isRTLLanguage(language) ? "rtl" : "ltr";
  const isRTL = isRTLLanguage(language);

  const value = useMemo(
    () => ({ language, setLanguage, t, dir, isRTL }),
    [language, setLanguage, t, dir, isRTL],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useTranslation() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useTranslation must be used within a LanguageProvider");
  }
  return context;
}
