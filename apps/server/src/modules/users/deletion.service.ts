import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { AppContext } from "../../context";
import { auditLog, otpCodes, refreshTokens, users } from "../../db/schema";
import {
  addresses,
  bookings,
  businessMembers,
  customerFavourites,
  issues,
  jobAssignments,
  jobOffers,
  locationPings,
  notifications,
  partnerBankAccounts,
  partnerDocuments,
  partnerProfiles,
  partnerTimeOff,
  paymentMethods,
  pushTokens,
  sosEvents,
  subscriptions,
  uploads,
} from "../../db/schema";
import { AppError } from "../../lib/errors";
import { balance } from "../money/ledger.service";

/** Why an account can't be deleted yet. Each code has its own message in the apps. */
export type DeletionBlocker =
  | "account_suspended"
  | "open_bookings"
  | "active_subscription"
  | "wallet_balance"
  | "business_owner"
  | "open_jobs"
  | "unsettled_earnings"
  | "open_issue"
  | "active_sos";

const UNFINISHED = ["requested", "confirmed", "partner_assigned", "on_the_way", "arrived", "in_progress", "rescheduled", "disputed"] as const;
const OPEN_ISSUE = ["open", "waiting_customer", "escalated"] as const;

type Account = { id: string; role: "customer" | "partner" };

async function liveAccount(ctx: AppContext, { id }: Account) {
  const user = await ctx.db.query.users.findFirst({ where: eq(users.id, id) });
  if (!user || user.deletedAt) throw new AppError(401, "unauthorized", "Account not found");
  return user;
}

/** Money, work or disputes that have to be finished first. Empty means the account can go. */
export async function deletionBlockers(ctx: AppContext, account: Account): Promise<DeletionBlocker[]> {
  const user = await liveAccount(ctx, account);
  const { id, role } = account;
  const found: DeletionBlocker[] = [];
  // Otherwise deleting and signing up again would lift the suspension.
  if (user.status === "suspended") found.push("account_suspended");

  if (role === "customer") {
    if (await ctx.db.query.bookings.findFirst({ where: and(eq(bookings.customerId, id), inArray(bookings.status, [...UNFINISHED])) })) found.push("open_bookings");
    if (await ctx.db.query.subscriptions.findFirst({ where: and(eq(subscriptions.customerId, id), ne(subscriptions.status, "cancelled")) })) found.push("active_subscription");
    if ((await balance(ctx, "customer_wallet", id)) !== 0) found.push("wallet_balance");
    if (await ctx.db.query.businessMembers.findFirst({ where: and(eq(businessMembers.userId, id), eq(businessMembers.role, "owner")) })) found.push("business_owner");
    if (await ctx.db.query.issues.findFirst({ where: and(eq(issues.customerId, id), inArray(issues.status, [...OPEN_ISSUE])) })) found.push("open_issue");
    return found;
  }

  const jobs = await ctx.db
    .select({ status: bookings.status, doneAt: jobAssignments.completedAt })
    .from(jobAssignments)
    .innerJoin(bookings, eq(bookings.id, jobAssignments.bookingId))
    .where(and(eq(jobAssignments.partnerId, id), eq(jobAssignments.active, true), inArray(bookings.status, [...UNFINISHED, "completed"])));
  if (jobs.some((j) => !j.doneAt && j.status !== "completed")) found.push("open_jobs");
  // Finished jobs are paid out when they close, so wait for that and for the balance to be paid.
  const owed = (await balance(ctx, "partner_earnings", id)) !== 0 || (await balance(ctx, "partner_cash", id)) !== 0;
  if (owed || jobs.some((j) => j.doneAt || j.status === "completed")) found.push("unsettled_earnings");
  if (await ctx.db.query.issues.findFirst({ where: and(eq(issues.partnerId, id), inArray(issues.status, [...OPEN_ISSUE])) })) found.push("open_issue");
  if (await ctx.db.query.sosEvents.findFirst({ where: and(eq(sosEvents.partnerId, id), eq(sosEvents.status, "active")) })) found.push("active_sos");
  return found;
}

/**
 * Deletes a customer or cleaner account: sign-ins, contact details, saved cards, documents, bank
 * details and location history go. Bookings, payments, invoices, ratings and support cases are kept
 * (tax and dispute records), no longer tied to a name or phone number. The same phone can sign up again.
 */
export async function deleteAccount(ctx: AppContext, account: Account) {
  const blockers = await deletionBlockers(ctx, account);
  if (blockers.length) throw new AppError(409, "deletion_blocked", "Finish these first, then delete your account", { details: { blockers } });
  const user = await liveAccount(ctx, account);
  const { id, role } = account;
  const now = ctx.now();

  const files = role === "partner" ? await ctx.db.select({ key: partnerDocuments.fileKey }).from(partnerDocuments).where(eq(partnerDocuments.partnerId, id)) : [];

  await ctx.db.transaction(async (tx) => {
    await tx.delete(refreshTokens).where(eq(refreshTokens.userId, id));
    if (user.phone) await tx.delete(otpCodes).where(and(eq(otpCodes.phone, user.phone), eq(otpCodes.purpose, role === "partner" ? "login_partner" : "login_customer")));
    await tx.delete(pushTokens).where(eq(pushTokens.userId, id));
    await tx.delete(notifications).where(eq(notifications.userId, id));
    await tx.delete(paymentMethods).where(eq(paymentMethods.userId, id));
    await tx.delete(customerFavourites).where(or(eq(customerFavourites.customerId, id), eq(customerFavourites.partnerId, id)));

    if (role === "customer") {
      await tx.delete(businessMembers).where(eq(businessMembers.userId, id));
      // Gate codes and entry instructions aren't needed for any record.
      await tx.update(bookings).set({ addressSnapshot: sql`${bookings.addressSnapshot} - 'accessNotes'` }).where(eq(bookings.customerId, id));
      // Old bookings keep their own copy of the address; the saved ones are emptied.
      await tx
        .update(addresses)
        .set({ label: "Deleted", line1: "", accessNotes: null, lat: 0, lng: 0, bedrooms: null, isDefault: false, deletedAt: now })
        .where(and(eq(addresses.userId, id), isNull(addresses.businessId)));
    } else {
      await tx.update(subscriptions).set({ preferredPartnerId: null }).where(eq(subscriptions.preferredPartnerId, id));
      await tx.update(jobOffers).set({ status: "withdrawn" }).where(and(eq(jobOffers.partnerId, id), eq(jobOffers.status, "pending")));
      await tx.delete(partnerDocuments).where(eq(partnerDocuments.partnerId, id));
      await tx.delete(partnerBankAccounts).where(eq(partnerBankAccounts.partnerId, id));
      await tx.delete(partnerTimeOff).where(eq(partnerTimeOff.partnerId, id));
      // Positions recorded during a booking stay with that booking's records.
      await tx.delete(locationPings).where(and(eq(locationPings.partnerId, id), isNull(locationPings.bookingId)));
      if (files.length) await tx.delete(uploads).where(inArray(uploads.key, files.map((f) => f.key)));
      await tx
        .update(partnerProfiles)
        .set({ fullName: null, dateOfBirth: null, nationality: null, languages: [], homeArea: null, homeLat: null, homeLng: null, lastLat: null, lastLng: null, lastSeenAt: null, emergencyContact: null, skills: [], zoneIds: [], online: false, applicationStatus: "rejected" })
        .where(eq(partnerProfiles.userId, id));
    }

    await tx
      .update(users)
      .set({ name: null, phone: null, email: null, referralCode: null, status: "suspended", deletedAt: now })
      .where(eq(users.id, id));
    await tx.insert(auditLog).values({ actorId: id, actorRole: role, action: "account.deleted", entity: "user", entityId: id, at: now });
  });

  // After the commit: a file that fails to delete is logged, not a reason to bring the account back.
  for (const { key } of files) await ctx.storage.delete(key).catch((err) => ctx.logger.error({ err, key }, "could not delete a file of a deleted account"));
}
