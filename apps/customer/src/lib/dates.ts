import type { Locale } from "@petals/i18n";
import { intlTag } from "./i18n";

const DUBAI_OFFSET_MS = 4 * 3600_000; // Asia/Dubai has no daylight saving

/** "YYYY-MM-DD" in Dubai, `offsetDays` from today. */
export function dubaiDate(offsetDays = 0, from: Date = new Date()): string {
  return new Date(from.getTime() + DUBAI_OFFSET_MS + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/** Hour of day (0–23) in Dubai. */
export function dubaiHour(d: Date = new Date()): number {
  return new Date(d.getTime() + DUBAI_OFFSET_MS).getUTCHours();
}

/** A Dubai wall-clock time as a Date. */
export function fromDubai(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+04:00`);
}

/** Day-strip label for "YYYY-MM-DD": { dow: "Sat", num: "7", month: "Dec" }. */
export function dayParts(date: string, locale: Locale) {
  const d = fromDubai(date, "12:00");
  const tag = intlTag(locale);
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag, { timeZone: "Asia/Dubai", ...o }).format(d);
  return { dow: fmt({ weekday: "short" }), num: fmt({ day: "numeric" }), month: fmt({ month: "long" }), year: fmt({ year: "numeric" }) };
}

/** Weekday name for 0 = Sunday … 6 = Saturday. */
export function weekdayName(dow: number, locale: Locale, style: "long" | "short" = "long") {
  // 2023-01-01 was a Sunday.
  const d = new Date(Date.UTC(2023, 0, 1 + dow, 12));
  return new Intl.DateTimeFormat(intlTag(locale), { weekday: style, timeZone: "UTC" }).format(d);
}

/** "1 Dec 2026" for a date-only string. */
export function shortDate(date: string, locale: Locale) {
  return new Intl.DateTimeFormat(intlTag(locale), { timeZone: "Asia/Dubai", day: "numeric", month: "short", year: "numeric" }).format(fromDubai(date.slice(0, 10), "12:00"));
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
