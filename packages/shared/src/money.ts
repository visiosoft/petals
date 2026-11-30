/**
 * Money is always an integer number of fils (1 AED = 100 fils).
 * Never store or add money as floating-point dirhams.
 */
export type Fils = number;

export const VAT_RATE_BPS = 500; // 5.00 % in basis points

export function aed(amount: number): Fils {
  return Math.round(amount * 100);
}

/** Percentage of an amount, with the percentage in basis points (1000 = 10 %). Rounds half up. */
export function percentOf(amount: Fils, bps: number): Fils {
  return Math.round((amount * bps) / 10_000);
}

/** "AED 1,250.50" in English, "1250,50 AED" in Spanish. */
export function formatAed(fils: Fils, locale: "en" | "es" = "en"): string {
  const value = (fils / 100).toLocaleString(locale === "es" ? "es-ES" : "en-AE", {
    minimumFractionDigits: fils % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return locale === "es" ? `${value} AED` : `AED ${value}`;
}
