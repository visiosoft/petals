import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getLocales } from "expo-localization";
import { apiErrorMessage, isLocale, pickLocale, t as translate, type Locale, type MessageKey } from "@petals/i18n";
import { secureStorage } from "./storage";

interface LocaleValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  /** Switches between English and Spanish. */
  toggle: () => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  err: (e: unknown) => string;
}

const LocaleContext = createContext<LocaleValue | null>(null);
const KEY = "petals.locale";

/** Spanish if the phone is set to any Spanish variant (es-ES, es-MX…); English otherwise. */
function deviceLocale(): Locale {
  return pickLocale(getLocales()[0]?.languageCode);
}

/** Language follows the phone on first launch, then the person's choice. Switching takes effect at once. */
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(deviceLocale);

  useEffect(() => {
    void secureStorage.get(KEY).then((saved) => {
      if (isLocale(saved)) setLocaleState(saved);
    });
  }, []);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    void secureStorage.set(KEY, l);
  }, []);

  const t = useCallback((key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars), [locale]);
  const err = useCallback((e: unknown) => apiErrorMessage(locale, e), [locale]);

  const value = useMemo<LocaleValue>(
    () => ({ locale, setLocale, toggle: () => setLocale(locale === "en" ? "es" : "en"), t, err }),
    [locale, setLocale, t, err],
  );
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useLocale must be used inside LocaleProvider");
  return ctx;
}
