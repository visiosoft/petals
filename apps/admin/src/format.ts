import { useMemo } from "react";
import { KM_PER_MILE, formatPhone, formatUsd, fromLocal, kmToMiles, localParts as sharedLocalParts } from "@petals/shared";
import { formatDateTime, formatTime, type Locale } from "@petals/i18n";
import { useLocale } from "./locale";

export { addDays } from "@petals/shared";

/** "2026-11-30" — today's date in California. */
export function localToday(now = new Date()): string {
  return localParts(now).date;
}

/** "2026-11" — this month in California. */
export function localMonth(now = new Date()): string {
  return localToday(now).slice(0, 7);
}

/** "2026-11" + n months. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** California date + "HH:MM" → ISO (UTC) string for the API. */
export function localIso(date: string, time: string): string {
  return fromLocal(date, time).toISOString();
}

/** ISO → { date: "2026-11-30", time: "10:00" } in California time (for inputs). */
export function localParts(iso: string | Date): { date: string; time: string } {
  const { date, time } = sharedLocalParts(new Date(iso));
  return { date, time };
}

const SQFT_PER_M2 = 10.7639;
const FEET_PER_METER = 3.28084;

/** Site areas are stored in square meters and shown in sq ft. */
export const m2ToSqft = (m2: number) => Math.round(m2 * SQFT_PER_M2);
export const sqftToM2 = (sqft: number) => Math.max(1, Math.round(sqft / SQFT_PER_M2));

/** Check-in distances are stored in meters and shown in feet. */
export const metersToFeet = (meters: number) => Math.round(meters * FEET_PER_METER);
export const feetToMeters = (feet: number) => Math.round(feet / FEET_PER_METER);

/** Stored km → miles text for an input (one decimal). */
export function kmToMilesInput(km: number): string {
  return String(Math.round(kmToMiles(km) * 10) / 10);
}

/** Miles typed in an input → km. Keeps the stored value when the text wasn't changed, so saving doesn't drift. */
export function milesInputToKm(miles: string, storedKm?: number): number {
  if (storedKm != null && miles === kmToMilesInput(storedKm)) return storedKm;
  return Math.round(Number(miles) * KM_PER_MILE * 100) / 100;
}

const intlTag = (locale: Locale) => (locale === "es" ? "es-US" : "en-US");

/** "14:30" → "2:30 PM". */
export function clock(hhmm: string, locale: Locale, opts: { minutes?: boolean } = {}): string {
  const [h, m] = hhmm.split(":").map(Number) as [number, number | undefined];
  return new Intl.DateTimeFormat(intlTag(locale), { hour: "numeric", ...(opts.minutes !== false && { minute: "2-digit" }), hour12: true, timeZone: "UTC" }).format(new Date(Date.UTC(2000, 0, 1, h, m ?? 0)));
}

/** "45.50" → 4550. Returns null when the text isn't a number. */
export function toFils(dollars: string | number): number | null {
  const n = typeof dollars === "number" ? dollars : Number(String(dollars).replace(/,/g, "").trim());
  if (!Number.isFinite(n) || String(dollars).trim() === "") return null;
  return Math.round(n * 100);
}

/** 4550 → "45.50" for a dollar input. */
export function filsToInput(fils: number | null | undefined): string {
  return fils == null ? "" : (fils / 100).toFixed(2);
}

/** Basis points → "15" (percent text for inputs). */
export function bpsToPct(bps: number | null | undefined): string {
  return bps == null ? "" : String(bps / 100);
}

export function pctToBps(pct: string): number | null {
  const n = Number(pct);
  return Number.isFinite(n) && pct.trim() !== "" ? Math.round(n * 100) : null;
}

export function monthLabel(month: string, locale: Locale, short = false): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Intl.DateTimeFormat(intlTag(locale), { month: short ? "short" : "long", year: short ? undefined : "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** A plain date ("2026-12-11") shown as "Dec 11, 2026". */
export function plainDate(date: string, locale: Locale): string {
  return new Intl.DateTimeFormat(intlTag(locale), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

export interface Fmt {
  money: (fils: number | null | undefined) => string;
  dateTime: (iso: string | null | undefined, opts?: { weekday?: boolean; year?: boolean }) => string;
  date: (iso: string | null | undefined) => string;
  time: (iso: string | null | undefined) => string;
  plainDate: (date: string | null | undefined) => string;
  month: (month: string, short?: boolean) => string;
  /** A stored "HH:MM" time on the 12-hour clock. */
  clock: (hhmm: string) => string;
  phone: (e164: string | null | undefined) => string;
  /** A stored distance in km, shown as a number of miles. */
  miles: (km: number) => string;
  num: (n: number) => string;
  pct: (n: number) => string;
}

/** Locale-aware formatters. All times are shown in California (America/Los_Angeles) time. */
export function useFmt(): Fmt {
  const { locale } = useLocale();
  return useMemo<Fmt>(() => {
    const dash = "—";
    return {
      money: (fils) => (fils == null ? dash : formatUsd(fils, locale)),
      dateTime: (iso, opts) => (iso ? formatDateTime(iso, locale, opts) : dash),
      date: (iso) => (iso ? formatDateTime(iso, locale, { time: false, year: true }) : dash),
      time: (iso) => (iso ? formatTime(iso, locale) : dash),
      plainDate: (d) => (d ? plainDate(d, locale) : dash),
      month: (m, short) => monthLabel(m, locale, short),
      clock: (hhmm) => clock(hhmm, locale),
      phone: (p) => (p ? formatPhone(p) : dash),
      miles: (km) => kmToMiles(km).toLocaleString(intlTag(locale), { maximumFractionDigits: 1 }),
      num: (n) => n.toLocaleString(intlTag(locale)),
      pct: (n) => `${n.toLocaleString(intlTag(locale), { maximumFractionDigits: 1 })}%`,
    };
  }, [locale]);
}
