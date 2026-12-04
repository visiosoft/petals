import { formatTime, type Locale } from "@petals/i18n";
import { TIME_ZONE, addDays, fromLocal, localParts } from "@petals/shared";
import { intlTag } from "./i18n";

/** "YYYY-MM-DD" in California, `offsetDays` from today. */
export function localDate(offsetDays = 0, from: Date = new Date()): string {
  return addDays(localParts(from).date, offsetDays);
}

/** Hour of day (0–23) in California. */
export function localHour(d: Date = new Date()): number {
  return Math.floor(localParts(d).minutes / 60);
}

/** "14:30" (how the API sends times) → "2:30 PM". */
export function clockTime(hhmm: string, locale: Locale) {
  return formatTime(fromLocal("2026-01-15", hhmm), locale);
}

/** Day-strip label for "YYYY-MM-DD": { dow: "Sat", num: "7", month: "December" }. */
export function dayParts(date: string, locale: Locale) {
  const d = fromLocal(date, "12:00");
  const tag = intlTag(locale);
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag, { timeZone: TIME_ZONE, ...o }).format(d);
  return { dow: fmt({ weekday: "short" }), num: fmt({ day: "numeric" }), month: fmt({ month: "long" }), year: fmt({ year: "numeric" }) };
}

/** Weekday name for 0 = Sunday … 6 = Saturday. */
export function weekdayName(dow: number, locale: Locale, style: "long" | "short" = "long") {
  // 2023-01-01 was a Sunday.
  const d = new Date(Date.UTC(2023, 0, 1 + dow, 12));
  return new Intl.DateTimeFormat(intlTag(locale), { weekday: style, timeZone: "UTC" }).format(d);
}

/** "Dec 1, 2026" for a date-only string. */
export function shortDate(date: string, locale: Locale) {
  return new Intl.DateTimeFormat(intlTag(locale), { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric" }).format(fromLocal(date.slice(0, 10), "12:00"));
}

/** "2 hrs" / "2.5 hrs". */
export function hoursLabel(minutes: number) {
  const h = minutes / 60;
  return Number.isInteger(h) ? String(h) : h.toFixed(1);
}

/** "01:24:10" */
export function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}
