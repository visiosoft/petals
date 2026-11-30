import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { apiErrorMessage, isLocale, pickLocale, t as translate, type Locale, type MessageKey } from "@petals/i18n";

interface LocaleValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  /** Switches between English and Spanish. */
  toggle: () => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  /** A translated message for any error thrown by the API client. */
  err: (e: unknown) => string;
}

const LocaleContext = createContext<LocaleValue | null>(null);
const STORAGE_KEY = "petals_admin_locale";

/** Saved choice first, then the browser's language, then English. */
function initialLocale(): Locale {
  const saved = localStorage.getItem(STORAGE_KEY);
  return isLocale(saved) ? saved : pickLocale(navigator.language);
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(initialLocale);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, locale);
    document.documentElement.lang = locale;
  }, [locale]);

  const t = useCallback((key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars), [locale]);
  const err = useCallback((e: unknown) => apiErrorMessage(locale, e), [locale]);

  const value = useMemo<LocaleValue>(
    () => ({ locale, setLocale, toggle: () => setLocale((l) => (l === "en" ? "es" : "en")), t, err }),
    [locale, t, err],
  );
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useLocale must be used inside LocaleProvider");
  return ctx;
}
