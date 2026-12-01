import { useCallback, useMemo } from "react";
import { createTranslator, formatDateTime, formatTime } from "@petals/i18n";
import { formatAed } from "@petals/shared";
import { useLocale } from "@petals/mobile";
import { en, es, type StringKey } from "../strings";

const tx = createTranslator<StringKey>({ en, es });

/** Partner-app text, dates and money in the current language. */
export function useT() {
  const { locale, toggle, err: sharedErr } = useLocale();
  const t = useCallback((key: StringKey, vars?: Record<string, string | number>) => tx(locale, key, vars), [locale]);

  return useMemo(() => {
    /** Error message: partner-specific codes first, then the shared ones. */
    const err = (e: unknown): string => {
      const code = (e as { code?: unknown } | null)?.code;
      if (typeof code === "string" && `err.${code}` in en) return t(`err.${code}` as StringKey);
      return sharedErr(e);
    };
    const name = (o: { nameEn: string; nameEs: string } | null | undefined) => (o ? (locale === "es" ? o.nameEs : o.nameEn) : "");
    const service = (o: { serviceEn: string; serviceEs: string }) => (locale === "es" ? o.serviceEs : o.serviceEn);
    const hours = (min: number) => {
      const h = Math.floor(min / 60);
      const m = min % 60;
      if (!h) return t("fmt.min", { n: m });
      return m ? t("fmt.hrsMin", { h, m }) : h === 1 ? t("fmt.hr") : t("fmt.hrs", { n: h });
    };
    const property = (type: string | null | undefined, bedrooms: number | null | undefined) => {
      const known = ["apartment", "villa", "office", "warehouse", "other"];
      const label = type && known.includes(type) ? t(`property.${type}` as StringKey) : type ?? "";
      return bedrooms ? `${label}${label ? ", " : ""}${t("fmt.br", { n: bedrooms })}` : label;
    };
    return {
      t,
      locale,
      toggle,
      err,
      name,
      service,
      hours,
      property,
      money: (fils: number) => formatAed(fils, locale),
      dt: (d: string | Date, opts?: { weekday?: boolean; time?: boolean; year?: boolean }) => formatDateTime(d, locale, opts),
      time: (d: string | Date) => formatTime(d, locale),
    };
  }, [locale, toggle, sharedErr, t]);
}

export type Tx = ReturnType<typeof useT>;
