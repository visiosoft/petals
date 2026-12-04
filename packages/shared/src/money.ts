/**
 * Money is always an integer number of cents (1 USD = 100 cents).
 * Never store or add money as floating-point dollars.
 * (The type and the database columns are still named "fils" from the first build; they hold cents.)
 */
export type Fils = number;

/** Cleaning services are generally not subject to sales tax in California. In basis points. */
export const VAT_RATE_BPS: number = 0;

export function usd(amount: number): Fils {
  return Math.round(amount * 100);
}

/** Percentage of an amount, with the percentage in basis points (1000 = 10 %). Rounds half up. */
export function percentOf(amount: Fils, bps: number): Fils {
  return Math.round((amount * bps) / 10_000);
}

/** "$1,250.50", dropping ".00", in both English and US Spanish. */
export function formatUsd(cents: Fils, locale: "en" | "es" = "en"): string {
  const value = (Math.abs(cents) / 100).toLocaleString(locale === "es" ? "es-US" : "en-US", {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${cents < 0 ? "-" : ""}$${value}`;
}
