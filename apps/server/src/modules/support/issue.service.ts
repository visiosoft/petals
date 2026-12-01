import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import type { AdminRole } from "@petals/shared";
import type { AppContext } from "../../context";
import { bookings, issuePhotos, issues, jobAssignments, locationPings, messages, uploads, users, type Issue } from "../../db/schema";
import { randomToken } from "../../lib/crypto";
import { AppError } from "../../lib/errors";
import { nextIssueRef } from "../../lib/refs";
import { addMinutes } from "../../lib/time";
import { bookingDetail, createBooking } from "../bookings/booking.service";
import { getBooking, logEvent, transition } from "../bookings/booking.state";
import { audit } from "../auth/admin.service";
import { creditWallet, post } from "../money/ledger.service";
import { refundBooking } from "../money/payment.service";
import { notify } from "../notifications/notify";

export const ISSUE_TYPES = ["missed_area", "damage", "late", "behaviour", "billing", "other", "incident", "payout"] as const;

/** Customer (or partner) reports a problem. Within 24 h of completion it becomes a dispute and holds the partner's pay. */
export async function createIssue(
  ctx: AppContext,
  by: { id: string; role: "customer" | "partner" | "admin" },
  input: { bookingId?: string | null; type: (typeof ISSUE_TYPES)[number]; description: string; photoKeys?: string[] },
) {
  let b = input.bookingId ? await getBooking(ctx, input.bookingId) : null;
  if (b && by.role === "customer" && b.customerId !== by.id) throw new AppError(403, "forbidden", "Not your booking");
  if (b && by.role === "partner") {
    const a = await ctx.db.query.jobAssignments.findFirst({ where: and(eq(jobAssignments.bookingId, b.id), eq(jobAssignments.partnerId, by.id)) });
    if (!a) throw new AppError(403, "forbidden", "Not your job");
  }
  for (const key of input.photoKeys ?? []) {
    const u = await ctx.db.query.uploads.findFirst({ where: eq(uploads.key, key) });
    if (!u || u.ownerId !== by.id) throw new AppError(400, "invalid_upload", "Upload the photos first");
  }
  const partners = b ? await ctx.db.select({ id: jobAssignments.partnerId }).from(jobAssignments).where(and(eq(jobAssignments.bookingId, b.id), eq(jobAssignments.active, true))) : [];
  const isDispute = by.role === "customer" && b?.status === "completed";
  const urgent = input.type === "damage" || input.type === "incident" || input.type === "behaviour";

  const [issue] = await ctx.db
    .insert(issues)
    .values({
      ref: await nextIssueRef(ctx.db),
      bookingId: b?.id ?? null,
      customerId: b?.customerId ?? (by.role === "customer" ? by.id : null),
      partnerId: by.role === "partner" ? by.id : partners[0]?.id ?? null,
      raisedByRole: by.role,
      type: input.type,
      description: input.description,
      isDispute,
      priority: urgent ? "urgent" : "normal",
      createdAt: ctx.now(),
    })
    .returning();
  if (input.photoKeys?.length) await ctx.db.insert(issuePhotos).values(input.photoKeys.map((k) => ({ issueId: issue!.id, fileKey: k, uploadedBy: by.id })));
  await ctx.db.insert(messages).values({ issueId: issue!.id, senderId: by.id, senderRole: by.role, body: input.description, createdAt: ctx.now() });
  if (b && isDispute) b = await transition(ctx, b.id, "disputed", { id: by.id, role: "customer" }, { message: `Dispute opened · ${issue!.ref}` });
  else if (b) await logEvent(ctx, b.id, "issue", by, { message: `${issue!.ref} · ${input.type}` });
  ctx.bus.emit("admin", "alert", { type: "issue", issueId: issue!.id, ref: issue!.ref, urgent, dispute: isDispute });
  return issue!;
}

export async function issueDetail(ctx: AppContext, issue: Issue, viewer: { id: string; role: "customer" | "partner" | "admin" }) {
  if (viewer.role === "customer" && issue.customerId !== viewer.id) throw new AppError(403, "forbidden", "Not your issue");
  if (viewer.role === "partner" && issue.partnerId !== viewer.id) throw new AppError(403, "forbidden", "Not your issue");
  const [photos, msgs] = await Promise.all([
    ctx.db.select().from(issuePhotos).where(eq(issuePhotos.issueId, issue.id)),
    ctx.db.select().from(messages).where(eq(messages.issueId, issue.id)).orderBy(asc(messages.createdAt)),
  ]);
  const senders = msgs.length ? await ctx.db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, [...new Set(msgs.map((m) => m.senderId))])) : [];
  const base = {
    id: issue.id,
    ref: issue.ref,
    type: issue.type,
    status: issue.status,
    isDispute: issue.isDispute,
    priority: issue.priority,
    description: issue.description,
    createdAt: issue.createdAt,
    resolvedAt: issue.resolvedAt,
    offeredResolutions: issue.offeredResolutions,
    chosenResolution: issue.chosenResolution,
    photos: photos.map((p) => ({ id: p.id, url: ctx.storage.url(p.fileKey) })),
    messages: msgs.map((m) => ({ id: m.id, body: m.body, senderRole: m.senderRole, senderName: senders.find((s) => s.id === m.senderId)?.name?.split(" ")[0] ?? null, createdAt: m.createdAt })),
    bookingId: issue.bookingId,
  };
  if (viewer.role !== "admin") return base;

  // Evidence for support: booking timeline, checklist, photos, GPS log.
  const booking = issue.bookingId ? await bookingDetail(ctx, await getBooking(ctx, issue.bookingId), { role: "admin", id: viewer.id }) : null;
  const pings = issue.bookingId
    ? await ctx.db.select().from(locationPings).where(eq(locationPings.bookingId, issue.bookingId)).orderBy(asc(locationPings.recordedAt)).limit(500)
    : [];
  const [customer, partner] = await Promise.all([
    issue.customerId ? ctx.db.query.users.findFirst({ where: eq(users.id, issue.customerId) }) : null,
    issue.partnerId ? ctx.db.query.users.findFirst({ where: eq(users.id, issue.partnerId) }) : null,
  ]);
  return {
    ...base,
    assignedTo: issue.assignedTo,
    partnerOutcome: issue.partnerOutcome,
    partnerDeductionFils: issue.partnerDeductionFils,
    customer: customer ? { id: customer.id, name: customer.name, phone: customer.phone } : null,
    partner: partner ? { id: partner.id, name: partner.name } : null,
    booking,
    gps: pings.map((p) => ({ lat: p.lat, lng: p.lng, at: p.recordedAt })),
  };
}

export async function getIssue(ctx: AppContext, id: string) {
  const issue = await ctx.db.query.issues.findFirst({ where: eq(issues.id, id) });
  if (!issue) throw new AppError(404, "not_found", "Issue not found");
  return issue;
}

export async function postIssueMessage(ctx: AppContext, issue: Issue, by: { id: string; role: "customer" | "partner" | "admin" }, body: string) {
  await issueDetail(ctx, issue, by); // access check
  const [m] = await ctx.db.insert(messages).values({ issueId: issue.id, senderId: by.id, senderRole: by.role, body, createdAt: ctx.now() }).returning();
  if (by.role === "admin") {
    if (issue.customerId) await notify(ctx, issue.customerId, "issue_update", { ref: issue.ref, message: body.slice(0, 140) }, { issueId: issue.id });
    if (issue.raisedByRole === "partner" && issue.partnerId) await notify(ctx, issue.partnerId, "issue_update", { ref: issue.ref, message: body.slice(0, 140) }, { issueId: issue.id });
  } else {
    ctx.bus.emit("admin", "issue.message", { issueId: issue.id, ref: issue.ref });
  }
  return m!;
}

/** Support offers the customer a choice (design: free re-clean · refund · wallet credit). */
export async function offerResolutions(ctx: AppContext, admin: { id: string; adminRole: AdminRole }, issue: Issue, options: { kind: "reclean" | "refund" | "credit"; amountFils: number; label: string }[], message?: string) {
  if (!options.length) throw new AppError(400, "options_required", "Offer at least one option");
  const offered = options.map((o) => ({ ...o, id: randomToken(6) }));
  await ctx.db.update(issues).set({ offeredResolutions: offered, status: "waiting_customer", assignedTo: issue.assignedTo ?? admin.id }).where(eq(issues.id, issue.id));
  if (message) await postIssueMessage(ctx, issue, { id: admin.id, role: "admin" }, message);
  else if (issue.customerId) await notify(ctx, issue.customerId, "issue_update", { ref: issue.ref, message: "Choose how you'd like us to fix it." }, { issueId: issue.id });
  await audit(ctx, { actorId: admin.id, actorRole: admin.adminRole, action: "issue.offer", entity: "issue", entityId: issue.id, meta: { offered } });
  return getIssue(ctx, issue.id);
}

async function applyResolution(ctx: AppContext, issue: Issue, choice: { kind: string; amountFils: number; label: string }, actor: { id: string; role: "customer" | "admin"; adminRole?: AdminRole }) {
  if (!issue.bookingId || !issue.customerId) return;
  const b = await getBooking(ctx, issue.bookingId);
  if (choice.kind === "refund") {
    // Customer-chosen refunds were already approved by support when offered.
    await refundBooking(ctx, b.id, choice.amountFils, { reason: `${issue.ref} · ${choice.label}`, actor: { id: actor.id, role: "system" }, issueId: issue.id });
  } else if (choice.kind === "credit") {
    await creditWallet(ctx, issue.customerId, choice.amountFils, "wallet_credit", { note: `${issue.ref} · ${choice.label}`, bookingId: b.id, actorId: actor.id });
  } else if (choice.kind === "reclean") {
    const start = addMinutes(ctx.now(), 24 * 60);
    const { booking } = await createBooking(ctx, {
      customerId: b.customerId,
      serviceId: b.serviceId,
      addressId: b.addressId,
      startAt: new Date(Math.ceil(start.getTime() / 3600_000) * 3600_000),
      cleaners: 1,
      durationMin: 60,
      notes: `Free re-clean for ${b.ref} (${issue.ref}): ${choice.label}`,
      payment: "none",
      manualDiscountFils: 1_000_000,
      manualDiscountReason: `Re-clean · ${issue.ref}`,
      preferredPartnerId: issue.partnerId,
      createdBy: { id: actor.id, role: "admin" },
    }).catch(() => ({ booking: null }));
    if (booking) await logEvent(ctx, b.id, "reclean", { role: "system" }, { message: `Free re-clean booked: ${booking.ref}` });
  }
}

export async function chooseResolution(ctx: AppContext, customerId: string, issue: Issue, optionId: string) {
  if (issue.customerId !== customerId) throw new AppError(403, "forbidden", "Not your issue");
  if (issue.status !== "waiting_customer") throw new AppError(409, "not_waiting", "Nothing to choose right now");
  const choice = issue.offeredResolutions?.find((o) => o.id === optionId);
  if (!choice) throw new AppError(400, "invalid_option", "Pick one of the options");
  const [claimed] = await ctx.db
    .update(issues)
    .set({ chosenResolution: optionId })
    .where(and(eq(issues.id, issue.id), eq(issues.status, "waiting_customer"), sql`${issues.chosenResolution} is null`))
    .returning();
  if (!claimed) throw new AppError(409, "already_chosen", "Already chosen");
  await applyResolution(ctx, issue, choice, { id: customerId, role: "customer" });
  await ctx.db.insert(messages).values({ issueId: issue.id, senderId: customerId, senderRole: "customer", body: `Chose: ${choice.label}`, createdAt: ctx.now() });
  ctx.bus.emit("admin", "issue.updated", { issueId: issue.id, ref: issue.ref, chosen: choice.kind });
  return getIssue(ctx, issue.id);
}

/**
 * Support closes the issue. For disputes this closes the booking, which releases
 * the partner's pay — minus a deduction if the partner was at fault.
 */
export async function resolveIssue(
  ctx: AppContext,
  admin: { id: string; adminRole: AdminRole },
  issue: Issue,
  input: { partnerOutcome?: "deduct" | "none"; deductionFils?: number; note?: string; refundFils?: number; creditFils?: number },
) {
  if (issue.status === "resolved") throw new AppError(409, "already_resolved", "Already resolved");
  if (input.refundFils && issue.bookingId) {
    await refundBooking(ctx, issue.bookingId, input.refundFils, { reason: `${issue.ref}${input.note ? ` · ${input.note}` : ""}`, actor: { id: admin.id, role: "admin", adminRole: admin.adminRole }, issueId: issue.id });
  }
  if (input.creditFils && issue.customerId) {
    await creditWallet(ctx, issue.customerId, input.creditFils, "wallet_credit", { note: issue.ref, bookingId: issue.bookingId ?? undefined, actorId: admin.id });
  }
  await ctx.db
    .update(issues)
    .set({ status: "resolved", resolvedAt: ctx.now(), resolvedBy: admin.id, partnerOutcome: input.partnerOutcome ?? null, partnerDeductionFils: input.partnerOutcome === "deduct" ? input.deductionFils ?? 0 : null })
    .where(eq(issues.id, issue.id));

  if (issue.bookingId) {
    const b = await getBooking(ctx, issue.bookingId);
    if (b.status === "disputed") await transition(ctx, b.id, "closed", { id: admin.id, role: "admin" }, { message: `Dispute resolved · ${issue.ref}` });
    if (input.partnerOutcome === "deduct" && input.deductionFils && issue.partnerId) {
      await post(ctx, { account: "partner_earnings", ownerId: issue.partnerId, amountFils: -input.deductionFils, kind: "deduction", bookingId: b.id, note: `${issue.ref}${input.note ? ` · ${input.note}` : ""}`, createdById: admin.id });
    }
  }
  if (input.note) await postIssueMessage(ctx, { ...issue, status: "resolved" }, { id: admin.id, role: "admin" }, input.note);
  await audit(ctx, { actorId: admin.id, actorRole: admin.adminRole, action: "issue.resolve", entity: "issue", entityId: issue.id, meta: input });
  return getIssue(ctx, issue.id);
}

export async function escalateIssue(ctx: AppContext, adminId: string, issue: Issue) {
  await ctx.db.update(issues).set({ status: "escalated", priority: "urgent" }).where(eq(issues.id, issue.id));
  ctx.bus.emit("admin", "alert", { type: "issue_escalated", issueId: issue.id, ref: issue.ref });
  await audit(ctx, { actorId: adminId, actorRole: "admin", action: "issue.escalate", entity: "issue", entityId: issue.id });
}

export async function listIssues(ctx: AppContext, filter: { status?: string; mine?: string; disputes?: boolean; customerId?: string; partnerId?: string }) {
  const rows = await ctx.db
    .select({ i: issues, customerName: users.name })
    .from(issues)
    .leftJoin(users, eq(users.id, issues.customerId))
    .where(
      and(
        ...(filter.status === "open" ? [inArray(issues.status, ["open", "waiting_customer", "escalated"])] : filter.status ? [eq(issues.status, filter.status as Issue["status"])] : []),
        ...(filter.mine ? [eq(issues.assignedTo, filter.mine)] : []),
        ...(filter.disputes ? [eq(issues.isDispute, true)] : []),
        ...(filter.customerId ? [eq(issues.customerId, filter.customerId)] : []),
        ...(filter.partnerId ? [eq(issues.partnerId, filter.partnerId)] : []),
      ),
    )
    .orderBy(desc(issues.priority), desc(issues.createdAt))
    .limit(200);
  const bookingRefs = rows.filter((r) => r.i.bookingId).length
    ? await ctx.db.select({ id: bookings.id, ref: bookings.ref }).from(bookings).where(inArray(bookings.id, rows.filter((r) => r.i.bookingId).map((r) => r.i.bookingId!)))
    : [];
  return rows.map(({ i, customerName }) => ({
    id: i.id,
    ref: i.ref,
    type: i.type,
    status: i.status,
    isDispute: i.isDispute,
    priority: i.priority,
    description: i.description,
    customerName,
    bookingRef: bookingRefs.find((b) => b.id === i.bookingId)?.ref ?? null,
    raisedByRole: i.raisedByRole,
    createdAt: i.createdAt,
  }));
}

export async function supportCounts(ctx: AppContext) {
  const [open] = await ctx.db.select({ n: count() }).from(issues).where(inArray(issues.status, ["open", "waiting_customer", "escalated"]));
  const [disputes] = await ctx.db.select({ n: count() }).from(issues).where(and(eq(issues.isDispute, true), inArray(issues.status, ["open", "waiting_customer", "escalated"])));
  return { open: open?.n ?? 0, disputes: disputes?.n ?? 0 };
}
