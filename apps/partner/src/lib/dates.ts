/** Calendar helpers in California time (dates as "YYYY-MM-DD", typed as MM/DD/YYYY). */
import { localParts } from "@petals/shared";
import type { Locale } from "@petals/i18n";

export { addDays, dowOf as weekday } from "@petals/shared";

export function localDate(d: Date | string = new Date()): string {
  return localParts(typeof d === "string" ? new Date(d) : d).date;
}

/** Noon UTC of a calendar date, safe to format in California time. */
export function dateAtNoon(iso: string): Date {
  return new Date(`${iso}T12:00:00Z`);
}

/** "14:30" (API value) → "2:30 PM". */
export function clockTime(hhmm: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "es" ? "es-US" : "en-US", { timeZone: "UTC", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(`2000-01-01T${hhmm}:00Z`));
}

/** "03/14/1991" (typed) → "1991-03-14"; null if not a real date. */
export function parseMdy(text: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const [, mo, d, y] = m;
  const iso = `${y}-${mo!.padStart(2, "0")}-${d!.padStart(2, "0")}`;
  const dt = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== iso) return null;
  return iso;
}

export function isoToMdy(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${m}/${d}/${y}`;
}

/** Adds slashes while typing a date: "0314" → "03/14". */
export function maskDate(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function minutesUntil(d: string | Date): number {
  return Math.round((new Date(d).getTime() - Date.now()) / 60_000);
}
