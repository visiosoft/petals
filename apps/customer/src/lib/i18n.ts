import { useCallback, useMemo } from "react";
import { useLocale } from "@petals/mobile";
import { formatDateTime, formatTime, type Locale } from "@petals/i18n";
import { formatAed } from "@petals/shared";
import { hasKey, tx, type StringKey } from "../strings";

type Vars = Record<string, string | number>;

/** "en-GB" / "es-ES" tag for Intl, always in Dubai time. */
export const intlTag = (l: Locale) => (l === "es" ? "es-ES" : "en-GB");

/**
 * This app's translator plus formatting helpers bound to the current language.
 *   t("home.greeting.morning")  · err(e)  · money(fils)  · date(iso)  · name({nameEn,nameEs})
 */
export function useT() {
  const { locale, setLocale, toggle, err: sharedErr } = useLocale();

  const t = useCallback((key: StringKey, vars?: Vars) => tx(locale, key, vars), [locale]);

  /** API error → translated message. App-specific codes first, then the shared ones. */
  const err = useCallback(
    (e: unknown) => {
      const code = (e as { code?: unknown } | null)?.code;
      if (typeof code === "string") {
        const key = `err.${code}`;
        if (hasKey(key)) return tx(locale, key);
      }
      return sharedErr(e);
    },
    [locale, sharedErr],
  );

  return useMemo(
    () => ({
      locale,
      setLocale,
      toggle,
      t,
      err,
      money: (fils: number) => formatAed(fils, locale),
      date: (d: string | Date, opts?: { weekday?: boolean; time?: boolean; year?: boolean }) => formatDateTime(d, locale, opts),
      time: (d: string | Date) => formatTime(d, locale),
      /** Picks nameEn / nameEs (or any *En / *Es pair). */
      name: (o: { nameEn: string; nameEs: string } | null | undefined) => (o ? (locale === "es" ? o.nameEs || o.nameEn : o.nameEn) : ""),
      pick: (en: string | null | undefined, es: string | null | undefined) => (locale === "es" ? es || en || "" : en || ""),
    }),
    [locale, setLocale, toggle, t, err],
  );
}

export type Translate = ReturnType<typeof useT>;
