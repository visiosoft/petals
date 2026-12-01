/**
 * Dubai time helpers. The UAE is UTC+4 all year (no daylight saving), so a fixed
 * offset is exact. Everything is stored in UTC; these convert at the edges.
 */
export const DUBAI_OFFSET_MS = 4 * 3600_000;

export interface DubaiParts {
  date: string; // "2026-11-30"
  time: string; // "10:00"
  dow: number; // 0 = Sunday … 6 = Saturday
  minutes: number; // minutes since local midnight
}

export function dubaiParts(d: Date): DubaiParts {
  const local = new Date(d.getTime() + DUBAI_OFFSET_MS);
  const date = local.toISOString().slice(0, 10);
  const time = local.toISOString().slice(11, 16);
  return { date, time, dow: local.getUTCDay(), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

/** "2026-11-30" + "10:00" (Dubai) → Date (UTC). */
export function fromDubai(date: string, time = "00:00"): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [hh, mm] = time.split(":").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, d, hh, mm) - DUBAI_OFFSET_MS);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMinutes(d: Date, minutes: number): Date {
  return new Date(d.getTime() + minutes * 60_000);
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return h * 60 + m;
}

export function minutesToTime(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** Start of the Dubai day containing `d`, as a UTC Date. */
export function dubaiDayStart(d: Date): Date {
  return fromDubai(dubaiParts(d).date);
}

export function dowOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}
