import { and, isNull, lt } from "drizzle-orm";
import type { AppContext } from "./context";
import { locationPings } from "./db/schema";
import { enqueue, registerJob } from "./lib/queue";
import { addDays, addMinutes, localParts, fromLocal } from "./lib/time";
import { autoCloseJob, holdExpireJob, lateCheckJob } from "./modules/bookings/booking.service";
import { runDispatch, expireOfferJob } from "./modules/dispatch/dispatch.service";
import { sendPushJob } from "./modules/notifications/notify";
import { documentExpiryJob } from "./modules/partners/partner.service";
import { chargeVisitJob, generateVisits } from "./modules/subscriptions/subscription.service";
import { generateContractVisits, generateInvoices } from "./modules/business/business.service";
import { sendBroadcastJob } from "./modules/reports/reports.service";

let registered = false;

/** Every background job type and its handler. */
export function registerAllJobs() {
  if (registered) return;
  registered = true;
  registerJob("dispatch.run", (ctx, p) => runDispatch(ctx, p.bookingId as string));
  registerJob("offer.expire", expireOfferJob);
  registerJob("booking.hold_expire", holdExpireJob);
  registerJob("booking.auto_close", autoCloseJob);
  registerJob("booking.late_check", lateCheckJob);
  registerJob("subscription.charge", chargeVisitJob);
  registerJob("push.send", sendPushJob);
  registerJob("broadcast.send", sendBroadcastJob);
  registerJob("daily", dailyJob);
}

/**
 * Once a day at 03:00 California: create upcoming subscription and contract visits,
 * send document reminders, and on the 1st invoice last month's business visits.
 */
async function dailyJob(ctx: AppContext) {
  const today = localParts(ctx.now()).date;
  await generateVisits(ctx);
  await generateContractVisits(ctx);
  await documentExpiryJob(ctx);
  await pruneLocationHistory(ctx);
  if (today.endsWith("-01")) {
    const lastMonth = addDays(today, -1).slice(0, 7);
    await generateInvoices(ctx, lastMonth);
  }
  await scheduleDaily(ctx);
}

/** Positions recorded between jobs are kept for 30 days; those tied to a booking stay as dispute evidence. */
async function pruneLocationHistory(ctx: AppContext) {
  await ctx.db.delete(locationPings).where(and(isNull(locationPings.bookingId), lt(locationPings.recordedAt, addMinutes(ctx.now(), -30 * 24 * 60))));
}

export async function scheduleDaily(ctx: AppContext) {
  const tomorrow = addDays(localParts(ctx.now()).date, 1);
  await enqueue(ctx, "daily", {}, { runAt: fromLocal(tomorrow, "03:00"), dedupeKey: `daily:${tomorrow}` });
}
