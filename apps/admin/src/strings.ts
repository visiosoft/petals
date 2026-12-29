/**
 * Admin-only screen text (English + Spanish). Shared text (statuses, nav, roles)
 * lives in @petals/i18n and is read with useLocale().t.
 *
 * Each area keeps its own dictionary under ./i18n/ so TypeScript checks that
 * every English key also has a Spanish line.
 */
import { useCallback } from "react";
import { createTranslator } from "@petals/i18n";
import { useLocale } from "./locale";
import { commonStrings } from "./i18n/common";
import { opsStrings } from "./i18n/ops";
import { bookingsStrings } from "./i18n/bookings";
import { peopleStrings } from "./i18n/people";
import { configStrings } from "./i18n/config";
import { moneyStrings } from "./i18n/money";
import { shellStrings } from "./i18n/shell";
import { affiliateStrings } from "./i18n/affiliates";
import { consultationStrings } from "./i18n/consultations";

const en = {
  ...commonStrings.en,
  ...opsStrings.en,
  ...bookingsStrings.en,
  ...peopleStrings.en,
  ...configStrings.en,
  ...moneyStrings.en,
  ...shellStrings.en,
  ...affiliateStrings.en,
  ...consultationStrings.en,
};

export type StringKey = keyof typeof en;

const es: Record<StringKey, string> = {
  ...commonStrings.es,
  ...opsStrings.es,
  ...bookingsStrings.es,
  ...peopleStrings.es,
  ...configStrings.es,
  ...moneyStrings.es,
  ...shellStrings.es,
  ...affiliateStrings.es,
  ...consultationStrings.es,
};

export const tx = createTranslator<StringKey>({ en, es });

export type Tr = (key: StringKey, vars?: Record<string, string | number>) => string;

/** `const tr = useT(); tr("c.save")` */
export function useT(): Tr {
  const { locale } = useLocale();
  return useCallback((key: StringKey, vars?: Record<string, string | number>) => tx(locale, key, vars), [locale]);
}
