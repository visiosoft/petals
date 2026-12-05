import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { REFUND_LIMIT_FILS, adminCan, type AdminRole } from "@petals/shared";
import type { AppContext } from "../../context";
import { bookings, extraCharges, invoices, paymentMethods, payments, processedEvents, ratings, users, jobAssignments, type Booking } from "../../db/schema";
import { AppError } from "../../lib/errors";
import { logEvent, transition, broadcastBooking } from "../bookings/booking.state";
import { reduceCommissionAfterRefund } from "../affiliates/affiliate.service";
import { notify } from "../notifications/notify";
import { balance, creditWallet, post } from "./ledger.service";
import { settleLateExtra } from "./settlement";
import type { PaymentEvent } from "../../payments/provider";

type Purpose = { kind: "booking"; booking: Booking } | { kind: "extra"; booking: Booking; extraChargeId: string } | { kind: "tip"; booking: Booking; tipFils: number };

/** Creates a pending payment and a hosted checkout page for it. */
export async function startCheckout(ctx: AppContext, purpose: Purpose, opts: { saveCard?: boolean; amountFils: number; expiresAt: Date; returnTo?: string }) {
  const b = purpose.booking;
  const customer = await ctx.db.query.users.findFirst({ where: eq(users.id, b.customerId) });
  const saved = await ctx.db.query.paymentMethods.findFirst({ where: eq(paymentMethods.userId, b.customerId) });
  const [payment] = await ctx.db
    .insert(payments)
    .values({
      bookingId: b.id,
      extraChargeId: purpose.kind === "extra" ? purpose.extraChargeId : null,
      userId: b.customerId,
      kind: "charge",
      method: "card",
      provider: ctx.payments.name,
      amountFils: opts.amountFils,
      tipFils: purpose.kind === "tip" ? purpose.tipFils : 0,
      state: "pending",
      createdAt: ctx.now(),
    })
    .returning();
  const description = purpose.kind === "booking" ? `Petals ${b.ref}` : purpose.kind === "extra" ? `Petals ${b.ref} · extra` : `Tip · ${b.ref}`;
  const back = opts.returnTo ?? `${ctx.config.publicUrl}/pay/done`;
  const session = await ctx.payments.createCheckout({
    paymentId: payment!.id,
    amountFils: opts.amountFils,
    description,
    customerEmail: customer?.email,
    providerCustomerId: saved?.provider === "stripe" ? saved.providerCustomerId : null,
    saveCard: !!opts.saveCard,
    successUrl: `${back}?payment=${payment!.id}&status=success`,
    cancelUrl: `${back}?payment=${payment!.id}&status=cancelled`,
    expiresAt: opts.expiresAt,
  });
  const [updated] = await ctx.db
    .update(payments)
    .set({ providerRef: session.providerRef, checkoutUrl: session.url })
    .where(eq(payments.id, payment!.id))
    .returning();
  return updated!;
}

/**
 * How much of `paidFils` went to the booking price itself. `paidFils` also holds money paid
 * for extra charges, which must not count towards the price (cash bookings can have both).
 * Extras charged to a business account are billed by invoice and never added to `paidFils`.
 */
async function paidTowardsPrice(ctx: AppContext, b: Booking) {
  const extras = await ctx.db
    .select()
    .from(extraCharges)
    .where(and(eq(extraCharges.bookingId, b.id), eq(extraCharges.status, "paid"), eq(extraCharges.onAccount, false)));
  return b.paidFils - extras.reduce((s, e) => s + e.amountFils + e.vatFils, 0);
}

/** Records money in against a booking and confirms it if fully paid. */
async function applyBookingPayment(ctx: AppContext, bookingId: string, amountFils: number, actor: { id?: string | null; role: "system" | "admin" }) {
  const [b] = await ctx.db
    .update(bookings)
    .set({ paidFils: sql`${bookings.paidFils} + ${amountFils}` })
    .where(eq(bookings.id, bookingId))
    .returning();
  if (!b) return;
  const towardsPrice = await paidTowardsPrice(ctx, b);
  if (towardsPrice >= b.totalFils && b.paymentStatus === "unpaid") {
    await ctx.db.update(bookings).set({ paymentStatus: "paid", holdExpiresAt: null }).where(eq(bookings.id, bookingId));
    await logEvent(ctx, bookingId, "paid", actor, { message: `Paid ${(amountFils / 100).toFixed(2)}` });
    if (b.status === "requested") await transition(ctx, bookingId, "confirmed", actor);
    else broadcastBooking(ctx, b);
  } else if (b.paymentStatus === "unpaid" && b.holdExpiresAt) {
    // Money has arrived, so the slot is no longer released on the hold timer.
    await ctx.db.update(bookings).set({ holdExpiresAt: null }).where(eq(bookings.id, bookingId));
    await logEvent(ctx, bookingId, "note", actor, { message: `Part payment received · booking kept, $${((b.totalFils - towardsPrice) / 100).toFixed(2)} still to pay` });
    broadcastBooking(ctx, b);
  }
}

/** Card payment succeeded (webhook or the dev page). Safe to call twice. */
export async function paymentSucceeded(ctx: AppContext, paymentId: string, providerRef?: string, savedMethod?: PaymentEvent["savedMethod"]) {
  const [p] = await ctx.db
    .update(payments)
    .set({ state: "succeeded", ...(providerRef && { providerRef }) })
    .where(and(eq(payments.id, paymentId), inArray(payments.state, ["pending", "failed"])))
    .returning();
  if (!p) return; // already handled

  if (savedMethod && p.userId) {
    const exists = await ctx.db.query.paymentMethods.findFirst({ where: eq(paymentMethods.providerMethodId, savedMethod.providerMethodId) });
    if (!exists) {
      const hasDefault = await ctx.db.query.paymentMethods.findFirst({ where: eq(paymentMethods.userId, p.userId) });
      await ctx.db.insert(paymentMethods).values({ userId: p.userId, provider: ctx.payments.name, ...savedMethod, isDefault: !hasDefault });
    }
  }

  if (p.invoiceId) {
    // Business invoice paid by card: the invoice and every booking on it are paid.
    await ctx.db.update(invoices).set({ status: "paid", paidAt: ctx.now() }).where(eq(invoices.id, p.invoiceId));
    await ctx.db.update(bookings).set({ paymentStatus: "paid", paidFils: sql`${bookings.totalFils}` }).where(eq(bookings.invoiceId, p.invoiceId));
    return;
  }
  if (!p.bookingId) return;
  if (p.extraChargeId) {
    const [newlyPaid] = await ctx.db
      .update(extraCharges)
      .set({ status: "paid" })
      .where(and(eq(extraCharges.id, p.extraChargeId), ne(extraCharges.status, "paid")))
      .returning();
    if (newlyPaid) await settleLateExtra(ctx, p.bookingId, newlyPaid.partnerShareFils);
    const b = await ctx.db.query.bookings.findFirst({ where: eq(bookings.id, p.bookingId) });
    if (b) {
      await ctx.db.update(bookings).set({ paidFils: sql`${bookings.paidFils} + ${p.amountFils}` }).where(eq(bookings.id, b.id));
      await logEvent(ctx, b.id, "extra_charge_paid", { role: "system" }, { meta: { extraChargeId: p.extraChargeId, amountFils: p.amountFils } });
      broadcastBooking(ctx, b, { extraChargeId: p.extraChargeId });
      for (const a of await ctx.db.select().from(jobAssignments).where(and(eq(jobAssignments.bookingId, b.id), eq(jobAssignments.active, true)))) {
        ctx.bus.emit(`user:${a.partnerId}`, "extra_charge.updated", { bookingId: b.id, extraChargeId: p.extraChargeId, status: "paid" });
      }
    }
    return;
  }
  if (p.tipFils > 0) {
    await payTip(ctx, p.bookingId, p.tipFils);
    return;
  }
  await applyBookingPayment(ctx, p.bookingId, p.amountFils, { role: "system" });
}

export async function paymentFailed(ctx: AppContext, paymentId: string, message?: string) {
  await ctx.db
    .update(payments)
    .set({ state: "failed", failureMessage: message ?? null })
    .where(and(eq(payments.id, paymentId), eq(payments.state, "pending")));
  const p = await ctx.db.query.payments.findFirst({ where: eq(payments.id, paymentId) });
  if (p?.bookingId) ctx.bus.emit(`booking:${p.bookingId}`, "payment.failed", { paymentId, message });
}

/** Stripe (or dev) webhook entry point. */
export async function handlePaymentEvent(ctx: AppContext, event: PaymentEvent) {
  if (event.type === "ignored") return;
  const inserted = await ctx.db.insert(processedEvents).values({ id: event.id, provider: ctx.payments.name }).onConflictDoNothing().returning();
  if (!inserted.length) return; // duplicate delivery
  if (!event.paymentId) return;
  if (event.type === "checkout.completed") await paymentSucceeded(ctx, event.paymentId, undefined, event.savedMethod);
  else if (event.type === "checkout.expired") await paymentFailed(ctx, event.paymentId, "Checkout expired");
}

/** Pays the whole remaining amount from the customer's wallet, if it covers it. */
export async function payFromWallet(ctx: AppContext, b: Booking): Promise<boolean> {
  const due = b.totalFils - b.paidFils;
  if (due <= 0) return true;
  if ((await balance(ctx, "customer_wallet", b.customerId)) < due) return false;
  await post(ctx, { account: "customer_wallet", ownerId: b.customerId, amountFils: -due, kind: "wallet_spend", bookingId: b.id, note: b.ref });
  await ctx.db.insert(payments).values({ bookingId: b.id, userId: b.customerId, method: "wallet", provider: "wallet", amountFils: due, state: "succeeded", createdAt: ctx.now() });
  await applyBookingPayment(ctx, b.id, due, { role: "system" });
  return true;
}

/** Charges a saved card without the customer present (subscription visits). */
export async function chargeSavedCard(ctx: AppContext, b: Booking): Promise<boolean> {
  const method = await ctx.db.query.paymentMethods.findFirst({ where: and(eq(paymentMethods.userId, b.customerId), eq(paymentMethods.isDefault, true)) });
  if (!method?.providerCustomerId && ctx.payments.name === "stripe") return false;
  if (!method) return false;
  const due = b.totalFils - b.paidFils;
  const [p] = await ctx.db
    .insert(payments)
    .values({ bookingId: b.id, userId: b.customerId, method: "card", provider: ctx.payments.name, amountFils: due, state: "pending", createdAt: ctx.now() })
    .returning();
  const res = await ctx.payments.chargeSaved({
    paymentId: p!.id,
    amountFils: due,
    providerCustomerId: method.providerCustomerId ?? "",
    providerMethodId: method.providerMethodId,
    description: `Petals ${b.ref}`,
  });
  await ctx.db.update(payments).set({ providerRef: res.providerRef }).where(eq(payments.id, p!.id));
  if (res.succeeded) {
    await paymentSucceeded(ctx, p!.id);
    return true;
  }
  await paymentFailed(ctx, p!.id, res.message);
  return false;
}

/** Admin: record cash, bank transfer or invoice payment (Finance + Super admin by default). */
export async function markPaid(
  ctx: AppContext,
  admin: { id: string; adminRole: AdminRole },
  bookingId: string,
  input: { method: "cash" | "bank_transfer" | "invoice"; amountFils?: number; reference?: string; proofKey?: string; note?: string; collectedByPartnerId?: string },
) {
  if (!adminCan(admin.adminRole, "payments.mark_paid")) throw new AppError(403, "forbidden", "Your role can't mark bookings as paid");
  const b = await ctx.db.query.bookings.findFirst({ where: eq(bookings.id, bookingId) });
  if (!b) throw new AppError(404, "not_found", "Booking not found");
  if (b.status === "cancelled") throw new AppError(409, "booking_cancelled", "This booking is cancelled");
  const amount = input.amountFils ?? b.totalFils - (await paidTowardsPrice(ctx, b));
  if (amount <= 0) throw new AppError(409, "already_paid", "Nothing left to pay");
  if (input.method === "bank_transfer" && !input.reference) throw new AppError(400, "reference_required", "Add the bank reference");

  await ctx.db.insert(payments).values({
    bookingId,
    userId: b.customerId,
    method: input.method,
    provider: "manual",
    amountFils: amount,
    state: "succeeded",
    manualReference: input.reference,
    proofKey: input.proofKey,
    recordedById: admin.id,
    reason: input.note,
    createdAt: ctx.now(),
  });
  await ctx.db.update(bookings).set({ paymentMethod: input.method }).where(eq(bookings.id, bookingId));
  if (input.method === "cash" && input.collectedByPartnerId) {
    // The partner holds this cash; it's taken off their next payout.
    await post(ctx, { account: "partner_cash", ownerId: input.collectedByPartnerId, amountFils: amount, kind: "cash_collected", bookingId, note: b.ref, createdById: admin.id });
  }
  await logEvent(ctx, bookingId, "marked_paid", { id: admin.id, role: "admin" }, { message: `Marked paid · ${input.method}${input.reference ? ` · ${input.reference}` : ""}`, meta: { amount } });
  await applyBookingPayment(ctx, bookingId, amount, { id: admin.id, role: "admin" });
  return ctx.db.query.bookings.findFirst({ where: eq(bookings.id, bookingId) });
}

/**
 * Refunds part or all of what was paid. Card payments go back to the card;
 * wallet, cash and bank payments go to the wallet unless `destination` says otherwise.
 * Admin refunds are capped by role (Ops ≤ $100, Support ≤ $250).
 */
export async function refundBooking(
  ctx: AppContext,
  bookingId: string,
  amountFils: number,
  opts: { reason: string; actor: { id: string | null; role: "admin" | "system" | "customer"; adminRole?: AdminRole }; destination?: "original" | "wallet"; issueId?: string },
) {
  if (amountFils <= 0) return { refundedFils: 0, destination: "none" as const };
  if (opts.actor.role === "admin") {
    if (!opts.actor.adminRole || !adminCan(opts.actor.adminRole, "payments.refund")) throw new AppError(403, "forbidden", "Not allowed");
    const limit = REFUND_LIMIT_FILS[opts.actor.adminRole];
    if (limit !== null && amountFils > limit) throw new AppError(403, "refund_over_limit", `Your role can refund up to $${(limit / 100).toFixed(0)}`);
  }
  const b = await ctx.db.query.bookings.findFirst({ where: eq(bookings.id, bookingId) });
  if (!b) throw new AppError(404, "not_found", "Booking not found");
  const refundable = b.paidFils - b.refundedFils;
  if (amountFils > refundable) throw new AppError(400, "refund_too_large", `At most $${(refundable / 100).toFixed(2)} can be refunded`);

  let remaining = amountFils;
  let destination: "card" | "wallet" = "wallet";
  if (opts.destination !== "wallet") {
    const cardPayments = await ctx.db
      .select()
      .from(payments)
      .where(and(eq(payments.bookingId, bookingId), eq(payments.method, "card"), eq(payments.kind, "charge"), eq(payments.state, "succeeded")))
      .orderBy(desc(payments.createdAt));
    for (const p of cardPayments) {
      if (remaining <= 0 || !p.providerRef) break;
      const take = Math.min(remaining, p.amountFils);
      const { refundRef } = await ctx.payments.refund({ providerRef: p.providerRef, amountFils: take, reason: opts.reason });
      await ctx.db.insert(payments).values({
        bookingId,
        userId: b.customerId,
        kind: "refund",
        method: "card",
        provider: ctx.payments.name,
        providerRef: refundRef,
        amountFils: take,
        state: "succeeded",
        reason: opts.reason,
        issueId: opts.issueId,
        recordedById: opts.actor.id,
        createdAt: ctx.now(),
      });
      remaining -= take;
      destination = "card";
    }
  }
  if (remaining > 0) {
    await creditWallet(ctx, b.customerId, remaining, "wallet_refund", { note: `Refund · ${b.ref}`, bookingId, actorId: opts.actor.id ?? undefined, silent: true });
    await ctx.db.insert(payments).values({
      bookingId,
      userId: b.customerId,
      kind: "refund",
      method: "wallet",
      provider: "wallet",
      amountFils: remaining,
      state: "succeeded",
      reason: opts.reason,
      issueId: opts.issueId,
      recordedById: opts.actor.id,
      createdAt: ctx.now(),
    });
    if (destination !== "card") destination = "wallet";
  }

  const refunded = b.refundedFils + amountFils;
  await ctx.db
    .update(bookings)
    .set({ refundedFils: refunded, paymentStatus: refunded >= b.paidFils ? "refunded" : "partially_refunded" })
    .where(eq(bookings.id, bookingId));
  await reduceCommissionAfterRefund(ctx, bookingId);
  await logEvent(ctx, bookingId, "refund", { id: opts.actor.id, role: opts.actor.role === "customer" ? "customer" : opts.actor.role }, {
    message: `Refund $${(amountFils / 100).toFixed(2)} · ${opts.reason}`,
    meta: { amountFils, destination },
  });
  await notify(ctx, b.customerId, "refund_issued", { amount: { usd: amountFils }, destination: destination === "card" ? "your card (3–5 days)" : "your Petals wallet" }, { bookingId });
  return { refundedFils: amountFils, destination };
}

/** Tips go 100% to the partner(s) on the job. */
async function payTip(ctx: AppContext, bookingId: string, tipFils: number) {
  const b = await ctx.db.query.bookings.findFirst({ where: eq(bookings.id, bookingId) });
  if (!b) return;
  const partners = await ctx.db
    .select({ partnerId: jobAssignments.partnerId })
    .from(jobAssignments)
    .where(and(eq(jobAssignments.bookingId, bookingId), eq(jobAssignments.active, true)));
  if (!partners.length) return;
  const each = Math.floor(tipFils / partners.length);
  const customer = await ctx.db.query.users.findFirst({ where: eq(users.id, b.customerId), columns: { name: true } });
  for (const { partnerId } of partners) {
    await post(ctx, { account: "partner_earnings", ownerId: partnerId, amountFils: each, kind: "tip", bookingId, note: b.ref });
    await notify(ctx, partnerId, "tip_received", { amount: { usd: each }, customer: customer?.name?.split(" ")[0] ?? "your customer" }, { bookingId });
  }
  await ctx.db.update(ratings).set({ tipFils }).where(eq(ratings.bookingId, bookingId));
}

/** Tip from the wallet when it covers it, otherwise via checkout. */
export async function startTip(ctx: AppContext, b: Booking, tipFils: number, returnTo?: string) {
  if ((await balance(ctx, "customer_wallet", b.customerId)) >= tipFils) {
    await post(ctx, { account: "customer_wallet", ownerId: b.customerId, amountFils: -tipFils, kind: "wallet_spend", bookingId: b.id, note: `Tip · ${b.ref}` });
    await payTip(ctx, b.id, tipFils);
    return { paid: true as const };
  }
  const p = await startCheckout(ctx, { kind: "tip", booking: b, tipFils }, { amountFils: tipFils, expiresAt: new Date(ctx.now().getTime() + 3600_000), returnTo });
  return { paid: false as const, checkoutUrl: p.checkoutUrl!, paymentId: p.id };
}

export async function bookingPayments(ctx: AppContext, bookingId: string) {
  return ctx.db.select().from(payments).where(eq(payments.bookingId, bookingId)).orderBy(desc(payments.createdAt));
}
