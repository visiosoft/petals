import { and, count, eq, ne, sql } from "drizzle-orm";
import type { AppContext } from "../../context";
import { bookings, extraCharges, jobAssignments, ledgerEntries, partnerProfiles, referrals, users } from "../../db/schema";
import { recordCommission } from "../affiliates/affiliate.service";
import { notify } from "../notifications/notify";
import { getSetting } from "../settings/settings.service";
import { creditWallet, post } from "./ledger.service";

/**
 * When a booking closes, pay the partners: job pay plus their share of any
 * approved extra charges. Safe to run twice (skips if already paid).
 * Disputed bookings don't close until resolved, so their pay is held until then.
 */
export async function settleBooking(ctx: AppContext, bookingId: string) {
  const b = await ctx.db.query.bookings.findFirst({ where: eq(bookings.id, bookingId) });
  if (!b || b.status !== "closed") return;

  const assignments = await ctx.db
    .select()
    .from(jobAssignments)
    .where(and(eq(jobAssignments.bookingId, bookingId), eq(jobAssignments.active, true)));
  const extras = await ctx.db
    .select()
    .from(extraCharges)
    .where(and(eq(extraCharges.bookingId, bookingId), eq(extraCharges.status, "paid")));
  const extraShare = extras.reduce((s, e) => s + e.partnerShareFils, 0);

  for (const a of assignments) {
    const already = await ctx.db.query.ledgerEntries.findFirst({
      where: and(eq(ledgerEntries.ownerId, a.partnerId), eq(ledgerEntries.bookingId, bookingId), eq(ledgerEntries.kind, "job_pay")),
    });
    if (already) continue;
    await post(ctx, { account: "partner_earnings", ownerId: a.partnerId, amountFils: a.payoutFils, kind: "job_pay", bookingId, note: b.ref });
    if (extraShare) {
      await post(ctx, { account: "partner_earnings", ownerId: a.partnerId, amountFils: Math.round(extraShare / assignments.length), kind: "extra_share", bookingId, note: b.ref });
    }
    await ctx.db
      .update(partnerProfiles)
      .set({ jobsDone: sql`${partnerProfiles.jobsDone} + 1` })
      .where(eq(partnerProfiles.userId, a.partnerId));
  }

  await rewardReferral(ctx, b.customerId);
  await recordCommission(ctx, bookingId);
}

/**
 * An extra charge paid after its booking already closed: settleBooking has run
 * without it, so the partners get their share now. Before closing, this does nothing.
 */
export async function settleLateExtra(ctx: AppContext, bookingId: string, partnerShareFils: number) {
  if (!partnerShareFils) return;
  const settled = await ctx.db
    .select({ partnerId: ledgerEntries.ownerId })
    .from(ledgerEntries)
    .where(and(eq(ledgerEntries.bookingId, bookingId), eq(ledgerEntries.kind, "job_pay")));
  for (const { partnerId } of settled) {
    await post(ctx, { account: "partner_earnings", ownerId: partnerId, amountFils: Math.round(partnerShareFils / settled.length), kind: "extra_share", bookingId, note: "Extra charge paid after the job closed" });
  }
}

/** The referrer gets wallet credit once their friend's first booking is done. */
async function rewardReferral(ctx: AppContext, customerId: string) {
  const ref = await ctx.db.query.referrals.findFirst({ where: and(eq(referrals.refereeId, customerId), eq(referrals.status, "pending")) });
  if (!ref) return;
  const [closed] = await ctx.db
    .select({ n: count() })
    .from(bookings)
    .where(and(eq(bookings.customerId, customerId), eq(bookings.status, "closed")));
  if ((closed?.n ?? 0) < 1) return;
  const cfg = await getSetting(ctx, "referral");
  const done = await ctx.db
    .update(referrals)
    .set({ status: "rewarded", rewardedAt: ctx.now() })
    .where(and(eq(referrals.id, ref.id), eq(referrals.status, "pending")))
    .returning();
  if (!done.length) return;
  await creditWallet(ctx, ref.referrerId, cfg.referrerCreditFils, "referral", { note: "Referral reward", silent: true });
  const friend = await ctx.db.query.users.findFirst({ where: eq(users.id, customerId), columns: { name: true } });
  await notify(ctx, ref.referrerId, "referral_reward", { friend: friend?.name?.split(" ")[0] ?? "A friend", amount: { usd: cfg.referrerCreditFils } });
}

/** Has this customer booked before (anything not cancelled)? */
export async function hasPriorBookings(ctx: AppContext, customerId: string, exceptId?: string) {
  const [row] = await ctx.db
    .select({ n: count() })
    .from(bookings)
    .where(and(eq(bookings.customerId, customerId), ne(bookings.status, "cancelled"), ...(exceptId ? [ne(bookings.id, exceptId)] : [])));
  return (row?.n ?? 0) > 0;
}
