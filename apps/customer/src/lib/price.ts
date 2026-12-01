import type { Translate } from "./i18n";
import type { QuoteLine } from "./types";

/**
 * Price lines come from the server in English. Translate the ones we recognise
 * (cleaning formula, supplies, plan discounts, promo, add-on names) for Spanish.
 */
export function lineLabel(line: QuoteLine, tr: Translate, addons: { nameEn: string; nameEs: string }[] = []): string {
  const { t, locale } = tr;
  const cleaning = /^Cleaning \((\d+) × ([\d.]+) hrs × AED ([\d.]+)\)$/.exec(line.label);
  if (cleaning) return t("price.cleaningLine", { cleaners: cleaning[1]!, hours: cleaning[2]!, rate: tr.money(Math.round(Number(cleaning[3]) * 100)) });
  if (locale === "en") return line.label;
  const fixed: Record<string, Parameters<Translate["t"]>[0]> = {
    Supplies: "price.supplies",
    Weekly: "freq.weekly",
    "Every 2 weeks": "freq.biweekly",
    Monthly: "freq.monthly",
    Promo: "price.promo",
    "Friend referral": "price.referral",
    "Contract visit": "price.contractVisit",
  };
  const key = fixed[line.label];
  if (key) return t(key);
  const addon = addons.find((a) => a.nameEn === line.label);
  if (addon) return addon.nameEs || addon.nameEn;
  return line.label;
}
