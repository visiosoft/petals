/** California time helpers, shared with the apps. */
import { addDays, fromLocal, localParts } from "@petals/shared";

export { TIME_ZONE, addDays, addMinutes, dowOf, fromLocal, localDayStart, localParts, minutesToTime, timeToMinutes, type LocalParts } from "@petals/shared";

/**
 * Start of the California day `days` after the one containing `d`. Use this instead of
 * adding 24-hour blocks: the days the clocks change are 23 or 25 hours long.
 */
export function localDayOffset(d: Date, days: number): Date {
  return fromLocal(addDays(localParts(d).date, days));
}
