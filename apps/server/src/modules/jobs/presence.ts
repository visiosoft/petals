import { and, desc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import type { AppContext } from "../../context";
import { bookings, jobAssignments } from "../../db/schema";
import { distanceKm } from "../../lib/geo";

/** No position for this long means we no longer know where the cleaner is. */
export const NO_SIGNAL_MS = 10 * 60_000;
/** Further than this from the address (and past the check-in radius) while on the job counts as away. */
const MIN_AWAY_M = 300;

export type PresenceState = "available" | "travelling" | "on_site" | "away" | "no_signal";

/** Jobs a cleaner is physically busy with: they've started the trip or checked in, and haven't finished. */
export async function activeJobs(ctx: AppContext, partnerId?: string) {
  return ctx.db
    .select({ a: jobAssignments, b: bookings })
    .from(jobAssignments)
    .innerJoin(bookings, eq(bookings.id, jobAssignments.bookingId))
    .where(
      and(
        ...(partnerId ? [eq(jobAssignments.partnerId, partnerId)] : []),
        eq(jobAssignments.active, true),
        isNull(jobAssignments.completedAt),
        or(isNotNull(jobAssignments.startedTripAt), isNotNull(jobAssignments.checkedInAt)),
        inArray(bookings.status, ["on_the_way", "arrived", "in_progress"]),
      ),
    )
    .orderBy(desc(jobAssignments.startedTripAt));
}

export function presenceOf(input: {
  job: { checkedIn: boolean; lat: number; lng: number } | null;
  position: { lat: number; lng: number } | null;
  lastSeenAt: Date | null;
  now: Date;
  siteRadiusM: number;
}): { state: PresenceState; distanceM: number | null } {
  const { job, position, lastSeenAt, now, siteRadiusM } = input;
  const distanceM = job && position ? Math.round(distanceKm(position, job) * 1000) : null;
  if (!position || !lastSeenAt || now.getTime() - lastSeenAt.getTime() > NO_SIGNAL_MS) return { state: "no_signal", distanceM };
  if (!job || distanceM == null) return { state: "available", distanceM };
  if (distanceM <= siteRadiusM) return { state: "on_site", distanceM };
  if (!job.checkedIn) return { state: "travelling", distanceM };
  return { state: distanceM > Math.max(MIN_AWAY_M, siteRadiusM) ? "away" : "on_site", distanceM };
}
