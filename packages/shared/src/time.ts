/**
 * Business time is California time. Everything is stored in UTC; these convert at
 * the edges, including the daylight-saving changes in March and November.
 */
export const TIME_ZONE = "America/Los_Angeles";

export interface LocalParts {
  date: string; // "2026-11-30"
  time: string; // "10:00"
  dow: number; // 0 = Sunday … 6 = Saturday
  minutes: number; // minutes since local midnight
}

const wallClock = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

export function localParts(d: Date): LocalParts {
  const p = Object.fromEntries(wallClock.formatToParts(d).map((x) => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  const time = `${p.hour}:${p.minute}`;
  return { date, time, dow: dowOf(date), minutes: timeToMinutes(time) };
}

/** Local wall-clock minus UTC at the instant `t`, in milliseconds. */
function offsetAt(t: number): number {
  const p = localParts(new Date(t));
  const [y, m, d] = p.date.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d, 0, p.minutes) - Math.floor(t / 60_000) * 60_000;
}

/** "2026-11-30" + "10:00" (California) → Date (UTC). */
export function fromLocal(date: string, time = "00:00"): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [hh, mm] = time.split(":").map(Number) as [number, number];
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  // Two passes settle on the right offset on the days the clocks change.
  return new Date(wall - offsetAt(wall - offsetAt(wall)));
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

/** Start of the California day containing `d`, as a UTC Date. */
export function localDayStart(d: Date): Date {
  return fromLocal(localParts(d).date);
}

export function dowOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}
