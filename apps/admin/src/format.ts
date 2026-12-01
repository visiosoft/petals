import { useMemo } from "react";
import { formatAed } from "@petals/shared";
import { formatDateTime, formatTime, type Locale } from "@petals/i18n";
import { useLocale } from "./locale";

const DUBAI_OFFSET_MS = 4 * 3600_000;

/** "2026-11-30" — today's date in Dubai. */
export function dubaiToday(now = new Date()): string {
  return new Date(now.getTime() + DUBAI_OFFSET_MS).toISOString().slice(0, 10);
}

/** "2026-11" — this month in Dubai. */
export function dubaiMonth(now = new Date()): string {
  return dubaiToday(now).slice(0, 7);
}

/** "2026-11-30" + n days. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "2026-11" + n months. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** Dubai date + "HH:MM" → ISO (UTC) string for the API. */
export function dubaiIso(date: string, time: string): string {
  return new Date(`${date}T${time}:00+04:00`).toISOString();
}

/** ISO → { date: "2026-11-30", time: "10:00" } in Dubai time (for inputs). */
export function dubaiParts(iso: string | Date): { date: string; time: string } {
  const d = new Date(new Date(iso).getTime() + DUBAI_OFFSET_MS).toISOString();
  return { date: d.slice(0, 10), time: d.slice(11, 16) };
}

/** "45.50" → 4550. Returns null when the text isn't a number. */
export function toFils(aed: string | number): number | null {
  const n = typeof aed === "number" ? aed : Number(String(aed).replace(/,/g, "").trim());
  if (!Number.isFinite(n) || String(aed).trim() === "") return null;
  return Math.round(n * 100);
}

/** 4550 → "45.50" for an AED input. */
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
  return new Intl.DateTimeFormat(locale === "es" ? "es-ES" : "en-GB", { month: short ? "short" : "long", year: short ? undefined : "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** A plain date ("2026-12-11") shown as "11 Dec 2026". */
export function plainDate(date: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "es" ? "es-ES" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

export interface Fmt {
  money: (fils: number | null | undefined) => string;
  dateTime: (iso: string | null | undefined, opts?: { weekday?: boolean; year?: boolean }) => string;
  date: (iso: string | null | undefined) => string;
  time: (iso: string | null | undefined) => string;
  plainDate: (date: string | null | undefined) => string;
  month: (month: string, short?: boolean) => string;
  num: (n: number) => string;
  pct: (n: number) => string;
}

/** Locale-aware formatters. All times are shown in Asia/Dubai. */
export function useFmt(): Fmt {
  const { locale } = useLocale();
  return useMemo<Fmt>(() => {
    const dash = "—";
    return {
      money: (fils) => (fils == null ? dash : formatAed(fils, locale)),
      dateTime: (iso, opts) => (iso ? formatDateTime(iso, locale, opts) : dash),
      date: (iso) => (iso ? formatDateTime(iso, locale, { time: false, year: true }) : dash),
      time: (iso) => (iso ? formatTime(iso, locale) : dash),
      plainDate: (d) => (d ? plainDate(d, locale) : dash),
      month: (m, short) => monthLabel(m, locale, short),
      num: (n) => n.toLocaleString(locale === "es" ? "es-ES" : "en-GB"),
      pct: (n) => `${n.toLocaleString(locale === "es" ? "es-ES" : "en-GB", { maximumFractionDigits: 1 })}%`,
    };
  }, [locale]);
}
