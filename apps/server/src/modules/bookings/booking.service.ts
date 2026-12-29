import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { VAT_RATE_BPS, normalizePhone, percentOf, type JobStatus } from "@petals/shared";
import type { AppContext } from "../../context";
import {
  addresses,
  bookingAddons,
  bookingServices,
  bookingEvents,
  bookings,
  businessMembers,
  checklistItems,
  extraCharges,
  issues,
  jobAssignments,
  jobPhotos,
  partnerProfiles,
  payments,
  promotionRedemptions,
  promotions,
  ratings,
  services,
  users,
  zones,
  type Booking,
} from "../../db/schema";
import { AppError } from "../../lib/errors";
import { enqueue } from "../../lib/queue";
import { nextBookingRef } from "../../lib/refs";
import { addMinutes } from "../../lib/time";
import { nearestZone } from "../../lib/geo";
import { affiliateForBooking } from "../affiliates/affiliate.service";
import { codeGivesDiscount, quote, quoteToJson, type ExtraServiceInput, type Frequency } from "../catalog/catalog.service";
import { notify } from "../notifications/notify";
import { getSetting } from "../settings/settings.service";
import { balance, creditWallet } from "../money/ledger.service";
import { payFromWallet, refundBooking, startCheckout, startTip, bookingPayments } from "../money/payment.service";
import { hasPriorBookings } from "../money/settlement";
import { activePartnerIds, getBooking, logEvent, shortName, transition, broadcastBooking, type Actor } from "./booking.state";

export interface CreateBookingInput {
  customerId: string;
  serviceId: string;
  addressId: string;
  startAt: Date;
  cleaners?: number;
  durationMin?: number;
  units?: number;
  bringSupplies?: boolean;
  addonIds?: string[];
  /** More services in the same visit; see quote(). */
  extraServices?: ExtraServiceInput[];
  notes?: string | null;
  propertyType?: string | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  sqft?: number | null;
  promoCode?: string | null;
  preferredPartnerId?: string | null;
  frequency?: Frequency;
  subscriptionId?: string | null;
  businessId?: string | null;
  siteId?: string | null;
  contractId?: string | null;
  /**
   * card = hosted checkout · wallet · invoice (business accounts) · cash (admin only)
   * link = admin texts the checkout link · deferred = subscription visit, charged 48 h before
   * none = free (re-cleans)
   * request = website request: nothing is charged or held; the office confirms it and collects payment
   */
  payment: "card" | "wallet" | "invoice" | "cash" | "link" | "deferred" | "none" | "request";
  saveCard?: boolean;
  manualDiscountFils?: number;
  manualDiscountReason?: string;
  /** Fixed contract price (business contracts); skips the price list. */
  fixedSubtotalFils?: number;
  createdBy: Actor;
  returnTo?: string;
}

/**
 * A referred customer's one-time discount on their first booking (0 if none). A code with a discount
 * of its own replaces it; an affiliate code that only tracks doesn't. The quote and the booking both
 * use this, so the price shown is the price charged.
 */
export async function referralDiscountFor(ctx: AppContext, customerId: string, promoCode?: string | null): Promise<number> {
  if (promoCode && (await codeGivesDiscount(ctx, promoCode))) return 0;
  const u = await ctx.db.query.users.findFirst({ where: eq(users.id, customerId), columns: { referredById: true } });
  if (!u?.referredById || (await hasPriorBookings(ctx, customerId))) return 0;
  return (await getSetting(ctx, "referral")).friendDiscountFils;
}

/** Creates a booking, prices it on the server, and starts payment. */
export async function createBooking(ctx: AppContext, input: CreateBookingInput) {
  const bookingCfg = await getSetting(ctx, "booking");
  const isAdmin = input.createdBy.role === "admin" || input.createdBy.role === "system";
  if (!isAdmin && input.startAt < addMinutes(ctx.now(), bookingCfg.minLeadHours * 60)) {
    throw new AppError(400, "too_soon", `Book at least ${bookingCfg.minLeadHours} hours ahead`);
  }
  if (input.startAt < ctx.now()) throw new AppError(400, "in_past", "That time has passed");

  const address = await ctx.db.query.addresses.findFirst({ where: eq(addresses.id, input.addressId) });
  if (!address || address.deletedAt) throw new AppError(400, "invalid_address", "Address not found");
  const ownsAddress = address.userId === input.customerId || (address.businessId && address.businessId === input.businessId);
  if (!ownsAddress && !isAdmin) throw new AppError(403, "forbidden", "Not your address");

  if (input.businessId && !isAdmin) {
    const member = await ctx.db.query.businessMembers.findFirst({ where: and(eq(businessMembers.businessId, input.businessId), eq(businessMembers.userId, input.customerId)) });
    if (!member || member.role === "billing") throw new AppError(403, "forbidden", "You can't book for this business");
  }
  if ((input.payment === "cash" || input.payment === "link") && !isAdmin) throw new AppError(400, "invalid_payment", "Choose card or wallet");
  if (input.payment === "invoice" && !input.businessId) throw new AppError(400, "invalid_payment", "Invoices are for business accounts");

  // Referral: friend discount on their first booking.
  const customer = await ctx.db.query.users.findFirst({ where: eq(users.id, input.customerId) });
  if (!customer || customer.role !== "customer") throw new AppError(400, "invalid_customer", "Customer not found");
  const referralDiscount = await referralDiscountFor(ctx, customer.id, input.promoCode);

  const q = await quote(ctx, {
    serviceId: input.serviceId,
    cleaners: input.cleaners,
    durationMin: input.durationMin,
    units: input.units,
    bringSupplies: input.bringSupplies,
    addonIds: input.addonIds,
    extraServices: input.extraServices,
    startAt: input.startAt,
    frequency: input.frequency,
    promoCode: input.promoCode,
    bathrooms: input.bathrooms,
    sqft: input.sqft,
    customerId: input.customerId,
    manualDiscountFils: (input.manualDiscountFils ?? 0) + referralDiscount,
  });

  let { subtotalFils, vatFils, totalFils } = q;
  let lines = q.lines;
  if (input.fixedSubtotalFils != null) {
    subtotalFils = input.fixedSubtotalFils;
    vatFils = percentOf(subtotalFils, VAT_RATE_BPS);
    totalFils = subtotalFils + vatFils;
    lines = [{ label: "Contract visit", amountFils: subtotalFils, kind: "item" }];
  }
  if (referralDiscount) lines = lines.map((l) => (l.label === "Promo" ? { ...l, label: "Friend referral" } : l));

  if (input.payment === "wallet" && (await balance(ctx, "customer_wallet", input.customerId)) < totalFils) {
    throw new AppError(400, "wallet_insufficient", "Your wallet doesn't cover this booking");
  }

  const zoneList = await ctx.db.select().from(zones);
  const zone = address.zoneId ? zoneList.find((z) => z.id === address.zoneId) : nearestZone(address, zoneList);

  const ref = await nextBookingRef(ctx.db);
  const card = input.payment === "card" || input.payment === "link" || input.payment === "deferred";
  const holdExpiresAt =
    input.payment === "deferred" ? addMinutes(input.startAt, -24 * 60) : card ? addMinutes(ctx.now(), input.payment === "link" ? 30 : bookingCfg.unpaidHoldMinutes) : null;
  const [b] = await ctx.db
    .insert(bookings)
    .values({
      ref,
      customerId: input.customerId,
      businessId: input.businessId ?? null,
      siteId: input.siteId ?? null,
      contractId: input.contractId ?? null,
      subscriptionId: input.subscriptionId ?? null,
      serviceId: q.service.id,
      addressId: address.id,
      addressSnapshot: { label: address.label, line1: address.line1, area: address.area, city: address.city, accessNotes: address.accessNotes },
      zoneId: zone?.id ?? null,
      lat: address.lat,
      lng: address.lng,
      propertyType: input.propertyType ?? address.propertyType,
      bedrooms: input.bedrooms ?? address.bedrooms,
      bathrooms: input.bathrooms ?? null,
      sqft: input.sqft ?? null,
      units: q.units,
      cleaners: q.cleaners,
      durationMin: q.durationMin,
      startAt: input.startAt,
      endAt: addMinutes(input.startAt, q.durationMin),
      bringSupplies: q.bringSupplies,
      notes: input.notes ?? null,
      status: "requested",
      preferredPartnerId: input.preferredPartnerId ?? null,
      price: { ...quoteToJson(q), lines, subtotalFils, vatFils, totalFils, manualDiscountReason: input.manualDiscountReason ?? null },
      subtotalFils,
      vatFils,
      totalFils,
      partnerPayFils: q.partnerPayPerCleanerFils,
      paymentMethod: ({ card: "card", link: "card", deferred: "card", wallet: "wallet", none: "wallet", invoice: "invoice", cash: "cash", request: "card" } as const)[input.payment],
      holdExpiresAt,
      promotionId: q.promotionId,
      affiliateId: input.businessId ? null : await affiliateForBooking(ctx, customer, q.promotionId),
      createdByRole: input.createdBy.role === "system" ? "system" : input.createdBy.role === "admin" ? "admin" : "customer",
      createdById: input.createdBy.id ?? null,
      createdAt: ctx.now(),
    })
    .returning();
  const booking = b!;

  if (q.extras.length) {
    await ctx.db.insert(bookingServices).values(
      q.extras.map((e, i) => ({
        bookingId: booking.id,
        serviceId: e.service.id,
        position: i + 1,
        nameEn: e.service.nameEn,
        nameEs: e.service.nameEs,
        units: e.units,
        durationMin: e.durationMin,
        bringSupplies: e.bringSupplies,
        subtotalFils: e.subtotalFils,
        partnerPayFils: e.partnerPayFils,
      })),
    );
  }
  if (q.addons.length) {
    await ctx.db.insert(bookingAddons).values(q.addons.map((a) => ({ bookingId: booking.id, addonId: a.id, nameEn: a.nameEn, nameEs: a.nameEs, priceFils: a.priceFils, extraMinutes: a.extraMinutes })));
  }
  if (q.promotionId) {
    await ctx.db.insert(promotionRedemptions).values({ promotionId: q.promotionId, bookingId: booking.id, customerId: input.customerId, discountFils: q.promoDiscountFils });
    await ctx.db.update(promotions).set({ usedCount: sql`${promotions.usedCount} + 1` }).where(eq(promotions.id, q.promotionId));
  }
  await logEvent(ctx, booking.id, "created", input.createdBy, { message: input.createdBy.role === "admin" ? "Created by phone booking" : "Created in the app", toStatus: "requested" });
  if (input.manualDiscountFils) await logEvent(ctx, booking.id, "note", input.createdBy, { message: `Manual discount $${(input.manualDiscountFils / 100).toFixed(2)}: ${input.manualDiscountReason ?? ""}` });

  // ── Payment ──
  let checkoutUrl: string | null = null;
  let paymentId: string | null = null;
  const system: Actor = { role: "system" };
  if (totalFils === 0) {
    await ctx.db.update(bookings).set({ paymentStatus: "paid", holdExpiresAt: null }).where(eq(bookings.id, booking.id));
    await transition(ctx, booking.id, "confirmed", system);
  } else if (input.payment === "wallet") {
    await payFromWallet(ctx, booking);
  } else if (input.payment === "invoice" || input.payment === "cash" || input.payment === "none") {
    await transition(ctx, booking.id, "confirmed", input.createdBy.role === "admin" ? input.createdBy : system);
  } else if (input.payment === "request") {
    // Stays "requested" with no expiry until someone in the office confirms or cancels it.
  } else if (input.payment === "deferred") {
    const chargeAt = new Date(Math.max(ctx.now().getTime(), input.startAt.getTime() - 48 * 3600_000));
    await enqueue(ctx, "subscription.charge", { bookingId: booking.id }, { runAt: chargeAt, dedupeKey: `subcharge:${booking.id}` });
    await enqueue(ctx, "booking.hold_expire", { bookingId: booking.id }, { runAt: holdExpiresAt!, dedupeKey: `hold:${booking.id}` });
  } else {
    const p = await startCheckout(ctx, { kind: "booking", booking }, { amountFils: totalFils, expiresAt: holdExpiresAt!, saveCard: input.saveCard, returnTo: input.returnTo });
    checkoutUrl = p.checkoutUrl;
    paymentId = p.id;
    await enqueue(ctx, "booking.hold_expire", { bookingId: booking.id }, { runAt: holdExpiresAt!, dedupeKey: `hold:${booking.id}` });
    if (input.payment === "link" && customer.phone) {
      await ctx.sms.send(customer.phone, `Petals: pay $${(totalFils / 100).toFixed(2)} for booking ${ref} here: ${checkoutUrl} (held for 30 minutes)`);
      await logEvent(ctx, booking.id, "payment_link_sent", input.createdBy, { message: "Payment link sent by SMS" });
    }
  }
  return { booking: await getBooking(ctx, booking.id), checkoutUrl, paymentId };
}

/** New checkout link for an unpaid booking (e.g. the first card was declined). */
export async function retryPayment(ctx: AppContext, b: Booking, returnTo?: string) {
  if (b.status !== "requested" || b.paymentStatus !== "unpaid") throw new AppError(409, "not_payable", "This booking doesn't need payment");
  const cfg = await getSetting(ctx, "booking");
  const expiresAt = addMinutes(ctx.now(), cfg.unpaidHoldMinutes);
  await ctx.db.update(payments).set({ state: "cancelled" }).where(and(eq(payments.bookingId, b.id), eq(payments.state, "pending")));
  // The hold timer releases the slot, so it only applies while nothing has been paid.
  if (b.paidFils === 0) {
    await ctx.db.update(bookings).set({ holdExpiresAt: expiresAt }).where(eq(bookings.id, b.id));
    await enqueue(ctx, "booking.hold_expire", { bookingId: b.id }, { runAt: expiresAt, dedupeKey: `hold:${b.id}` });
  }
  return startCheckout(ctx, { kind: "booking", booking: b }, { amountFils: b.totalFils - b.paidFils, expiresAt, returnTo });
}

/** Job: an unpaid card booking reached its hold time. */
export async function holdExpireJob(ctx: AppContext, payload: Record<string, unknown>) {
  const b = await ctx.db.query.bookings.findFirst({ where: eq(bookings.id, payload.bookingId as string) });
  // A part-paid booking is never released automatically: operations collects the rest or cancels (which refunds).
  if (!b || b.status !== "requested" || b.paymentStatus !== "unpaid" || b.paidFils > 0) return;
  if (b.holdExpiresAt && b.holdExpiresAt > ctx.now()) {
    await enqueue(ctx, "booking.hold_expire", { bookingId: b.id }, { runAt: b.holdExpiresAt, dedupeKey: `hold:${b.id}` });
    return;
  }
  await ctx.db.update(payments).set({ state: "cancelled" }).where(and(eq(payments.bookingId, b.id), eq(payments.state, "pending")));
  await transition(ctx, b.id, "cancelled", { role: "system" }, { message: "Not paid in time", set: { cancelReason: "Not paid in time", cancelledByRole: "system" } });
  await notify(ctx, b.customerId, "hold_expired", { ref: b.ref }, { bookingId: b.id });
}

// ── Cancellation ─────────────────────────────────────────────────────────────

export interface CancelQuote {
  allowed: boolean;
  rule: "unpaid" | "free" | "within_window" | "on_the_way" | "partner_late" | "not_allowed";
  feeFils: number;
  refundFils: number;
  hoursBefore: number;
}

export async function cancelQuote(ctx: AppContext, b: Booking): Promise<CancelQuote> {
  const policy = await getSetting(ctx, "cancellation");
  const hoursBefore = (b.startAt.getTime() - ctx.now().getTime()) / 3600_000;
  const cancellable: JobStatus[] = ["requested", "confirmed", "partner_assigned", "rescheduled", "on_the_way"];
  if (!cancellable.includes(b.status)) return { allowed: false, rule: "not_allowed", feeFils: 0, refundFils: 0, hoursBefore };
  const paid = b.paidFils - b.refundedFils;
  if (b.paymentStatus === "unpaid" && b.paidFils === 0) return { allowed: true, rule: "unpaid", feeFils: 0, refundFils: 0, hoursBefore };
  if ((b.lateMinutes ?? 0) >= policy.partnerLateMinutes) return { allowed: true, rule: "partner_late", feeFils: 0, refundFils: paid, hoursBefore };
  let fee = 0;
  let rule: CancelQuote["rule"] = "free";
  if (b.status === "on_the_way") {
    fee = Math.round((b.totalFils * policy.onTheWayPercentBps) / 10_000);
    rule = "on_the_way";
  } else if (hoursBefore < policy.freeHoursBefore) {
    fee = policy.lateFeeFils;
    rule = "within_window";
  }
  fee = Math.min(fee, paid);
  return { allowed: true, rule, feeFils: fee, refundFils: paid - fee, hoursBefore };
}

export async function cancelBooking(ctx: AppContext, b: Booking, actor: Actor & { adminRole?: import("@petals/shared").AdminRole }, opts: { reason: string; waiveFee?: boolean }) {
  const q = await cancelQuote(ctx, b);
  if (!q.allowed) throw new AppError(409, "cannot_cancel", "This booking can't be cancelled now");
  const fee = opts.waiveFee && actor.role === "admin" ? 0 : q.feeFils;
  const refund = b.paidFils - b.refundedFils - fee;

  const updated = await transition(ctx, b.id, "cancelled", actor, {
    message: opts.reason,
    set: { cancelReason: opts.reason, cancelFeeFils: fee, cancelledByRole: actor.role },
  });
  if (refund > 0) await refundBooking(ctx, b.id, refund, { reason: `Cancelled: ${opts.reason}`, actor: { id: actor.id ?? null, role: "system" } });
  if (q.rule === "partner_late") {
    const policy = await getSetting(ctx, "cancellation");
    if (!b.lateCreditGiven) {
      await creditWallet(ctx, b.customerId, policy.partnerLateCreditFils, "wallet_credit", { note: "Late arrival", bookingId: b.id });
      await ctx.db.update(bookings).set({ lateCreditGiven: true }).where(eq(bookings.id, b.id));
    }
  }
  await notify(ctx, b.customerId, "booking_cancelled", {
    ref: b.ref,
    refundLine: refund > 0 ? `$${(refund / 100).toFixed(2)} will be refunded.` : fee > 0 ? `A $${(fee / 100).toFixed(2)} fee applied.` : "",
  }, { bookingId: b.id });
  return { booking: updated, feeFils: fee, refundFils: Math.max(0, refund) };
}

// ── Reschedule ───────────────────────────────────────────────────────────────

export async function rescheduleBooking(ctx: AppContext, b: Booking, actor: Actor, newStart: Date) {
  const cfg = await getSetting(ctx, "booking");
  if (actor.role !== "admin" && newStart < addMinutes(ctx.now(), cfg.minLeadHours * 60)) throw new AppError(400, "too_soon", `Pick a time at least ${cfg.minLeadHours} hours ahead`);
  const allowed: JobStatus[] = ["requested", "confirmed", "partner_assigned", "rescheduled"];
  if (!allowed.includes(b.status)) throw new AppError(409, "cannot_reschedule", "This booking can't be moved now");

  const previous = await activePartnerIds(ctx, b.id);
  const set = { startAt: newStart, endAt: addMinutes(newStart, b.durationMin), preferredPartnerId: previous[0] ?? b.preferredPartnerId, lateMinutes: null };
  if (b.status === "requested") {
    await ctx.db.update(bookings).set(set).where(eq(bookings.id, b.id));
    await logEvent(ctx, b.id, "rescheduled", actor, { message: `Moved to ${newStart.toISOString()}` });
    broadcastBooking(ctx, { ...b, ...set });
  } else {
    await transition(ctx, b.id, "rescheduled", actor, { message: `Moved from ${b.startAt.toISOString()} to ${newStart.toISOString()}`, set });
  }
  await notify(ctx, b.customerId, "booking_rescheduled", { ref: b.ref, when: newStart }, { bookingId: b.id });
  return getBooking(ctx, b.id);
}

// ── Completion, rating, auto-close ───────────────────────────────────────────

export async function confirmDone(ctx: AppContext, b: Booking, customerId: string) {
  if (b.customerId !== customerId) throw new AppError(403, "forbidden", "Not your booking");
  return transition(ctx, b.id, "closed", { id: customerId, role: "customer" }, { message: "Confirmed by customer" });
}

export async function autoCloseJob(ctx: AppContext, payload: Record<string, unknown>) {
  const b = await ctx.db.query.bookings.findFirst({ where: eq(bookings.id, payload.bookingId as string) });
  if (b?.status === "completed") await transition(ctx, b.id, "closed", { role: "system" }, { message: "Closed automatically after 24 hours" });
}

export async function rateBooking(ctx: AppContext, b: Booking, customerId: string, input: { stars: number; comment?: string | null; tipFils?: number; returnTo?: string }) {
  if (b.customerId !== customerId) throw new AppError(403, "forbidden", "Not your booking");
  if (!["completed", "closed"].includes(b.status)) throw new AppError(409, "not_finished", "You can rate once the job is done");
  const partners = await activePartnerIds(ctx, b.id);
  const existing = await ctx.db.query.ratings.findFirst({ where: eq(ratings.bookingId, b.id) });
  if (existing) throw new AppError(409, "already_rated", "You've already rated this job");
  await ctx.db.insert(ratings).values({ bookingId: b.id, customerId, partnerId: partners[0] ?? customerId, stars: input.stars, comment: input.comment ?? null, createdAt: ctx.now() });
  for (const p of partners) {
    await ctx.db
      .update(partnerProfiles)
      .set({ ratingSum: sql`${partnerProfiles.ratingSum} + ${input.stars}`, ratingCount: sql`${partnerProfiles.ratingCount} + 1` })
      .where(eq(partnerProfiles.userId, p));
    await notify(ctx, p, "rating_received", { stars: input.stars, comment: input.comment ? `"${input.comment}"` : "" }, { bookingId: b.id });
  }
  if (b.status === "completed") await transition(ctx, b.id, "closed", { id: customerId, role: "customer" }, { message: `Rated ${input.stars}★` });
  let tip: Awaited<ReturnType<typeof startTip>> | null = null;
  if (input.tipFils && input.tipFils > 0) tip = await startTip(ctx, b, input.tipFils, input.returnTo);
  return { tip };
}

/** Job: is the partner late? Alerts ops, tells the customer, and credits them past the threshold. */
export async function lateCheckJob(ctx: AppContext, payload: Record<string, unknown>) {
  const b = await ctx.db.query.bookings.findFirst({ where: eq(bookings.id, payload.bookingId as string) });
  if (!b || !["partner_assigned", "on_the_way"].includes(b.status)) return;
  const minutes = Math.floor((ctx.now().getTime() - b.startAt.getTime()) / 60_000);
  if (minutes <= 0) return;
  await ctx.db.update(bookings).set({ lateMinutes: minutes }).where(eq(bookings.id, b.id));
  ctx.bus.emit("admin", "alert", { type: "late", bookingId: b.id, ref: b.ref, minutes });
  const policy = await getSetting(ctx, "cancellation");
  if (minutes >= policy.partnerLateMinutes && !b.lateCreditGiven) {
    await creditWallet(ctx, b.customerId, policy.partnerLateCreditFils, "wallet_credit", { note: "Sorry for the late arrival", bookingId: b.id });
    await ctx.db.update(bookings).set({ lateCreditGiven: true }).where(eq(bookings.id, b.id));
    await logEvent(ctx, b.id, "late_credit", { role: "system" }, { message: `Partner ${minutes} min late · credit given` });
  } else if (minutes < policy.partnerLateMinutes) {
    await enqueue(ctx, "booking.late_check", { bookingId: b.id }, { runAt: addMinutes(b.startAt, policy.partnerLateMinutes), dedupeKey: `late2:${b.id}` });
  }
}

// ── Views ────────────────────────────────────────────────────────────────────

export type Viewer = { role: "customer" | "partner" | "admin"; id: string };

/** Everything a booking detail screen needs, shaped for who's looking. */
export async function bookingDetail(ctx: AppContext, b: Booking, viewer: Viewer) {
  const [service, addonRows, events, checklist, photos, extras, assignments, rating, payRows, issueRows, customer] = await Promise.all([
    ctx.db.query.services.findFirst({ where: eq(services.id, b.serviceId) }),
    ctx.db.select().from(bookingAddons).where(eq(bookingAddons.bookingId, b.id)),
    ctx.db.select().from(bookingEvents).where(eq(bookingEvents.bookingId, b.id)).orderBy(asc(bookingEvents.at)),
    ctx.db.select().from(checklistItems).where(eq(checklistItems.bookingId, b.id)).orderBy(asc(checklistItems.sortOrder)),
    ctx.db.select().from(jobPhotos).where(eq(jobPhotos.bookingId, b.id)).orderBy(asc(jobPhotos.createdAt)),
    ctx.db.select().from(extraCharges).where(eq(extraCharges.bookingId, b.id)).orderBy(asc(extraCharges.createdAt)),
    ctx.db.select().from(jobAssignments).where(eq(jobAssignments.bookingId, b.id)),
    ctx.db.query.ratings.findFirst({ where: eq(ratings.bookingId, b.id) }),
    bookingPayments(ctx, b.id),
    ctx.db.select({ id: issues.id, ref: issues.ref, status: issues.status, type: issues.type }).from(issues).where(eq(issues.bookingId, b.id)),
    ctx.db.query.users.findFirst({ where: eq(users.id, b.customerId) }),
  ]);
  const activeAssignments = assignments.filter((a) => a.active);
  const partnerIds = activeAssignments.map((a) => a.partnerId);
  const partnerRows = partnerIds.length
    ? await ctx.db
        .select({ id: users.id, name: users.name, phone: users.phone, ratingSum: partnerProfiles.ratingSum, ratingCount: partnerProfiles.ratingCount, jobsDone: partnerProfiles.jobsDone, lastLat: partnerProfiles.lastLat, lastLng: partnerProfiles.lastLng })
        .from(users)
        .innerJoin(partnerProfiles, eq(partnerProfiles.userId, users.id))
        .where(inArray(users.id, partnerIds))
    : [];

  const partners = activeAssignments.map((a) => {
    const p = partnerRows.find((r) => r.id === a.partnerId);
    return {
      id: a.partnerId,
      name: viewer.role === "admin" ? p?.name ?? null : shortName(p?.name),
      rating: p && p.ratingCount ? Math.round((p.ratingSum / p.ratingCount) * 10) / 10 : null,
      jobsDone: p?.jobsDone ?? 0,
      slot: a.slot,
      startedTripAt: a.startedTripAt,
      checkedInAt: a.checkedInAt,
      checkInDistanceM: a.checkInDistanceM,
      checkInFlagged: a.checkInFlagged,
      completedAt: a.completedAt,
      ...(viewer.role === "admin" && { phone: p?.phone, payoutFils: a.payoutFils, assignedBy: a.assignedBy, score: a.score }),
      // Live location only while the partner is travelling to the job (handoff §6).
      ...(a.startedTripAt && !a.checkedInAt && p?.lastLat != null && { location: { lat: p.lastLat, lng: p.lastLng } }),
    };
  });

  const extraServiceRows = await ctx.db.select().from(bookingServices).where(eq(bookingServices.bookingId, b.id)).orderBy(asc(bookingServices.position));
  const isPartnerViewer = viewer.role === "partner";
  const myAssignment = isPartnerViewer ? activeAssignments.find((a) => a.partnerId === viewer.id) : undefined;
  if (isPartnerViewer && !myAssignment && viewer.role === "partner") throw new AppError(403, "forbidden", "Not your job");

  const base = {
    id: b.id,
    ref: b.ref,
    status: b.status,
    service: service ? { id: service.id, slug: service.slug, nameEn: service.nameEn, nameEs: service.nameEs, pricingModel: service.pricingModel } : null,
    /** The other services when one booking holds several (empty otherwise). */
    extraServices: extraServiceRows.map((e) => ({ id: e.serviceId, nameEn: e.nameEn, nameEs: e.nameEs, units: e.units, durationMin: e.durationMin, bringSupplies: e.bringSupplies })),
    startAt: b.startAt,
    endAt: b.endAt,
    durationMin: b.durationMin,
    cleaners: b.cleaners,
    units: b.units,
    propertyType: b.propertyType,
    bedrooms: b.bedrooms,
    bathrooms: b.bathrooms,
    sqft: b.sqft,
    bringSupplies: b.bringSupplies,
    notes: b.notes,
    address: { ...(b.addressSnapshot as object), lat: b.lat, lng: b.lng },
    addons: addonRows.map((a) => ({ id: a.addonId, nameEn: a.nameEn, nameEs: a.nameEs, priceFils: a.priceFils })),
    partners,
    checklist: checklist.map((c) => ({ id: c.id, room: c.room, task: c.task, isAddon: c.isAddon, done: !!c.doneAt, skippedReason: c.skippedReason })),
    photos: photos.map((p) => ({ id: p.id, kind: p.kind, room: p.room, url: ctx.storage.url(p.fileKey), createdAt: p.createdAt })),
    extraCharges: extras.map((e) => ({ id: e.id, description: e.description, amountFils: e.amountFils, vatFils: e.vatFils, note: e.note, status: e.status, onAccount: e.onAccount, photoUrl: e.photoKey ? ctx.storage.url(e.photoKey) : null, createdAt: e.createdAt })),
    timeline: events
      .filter((e) => viewer.role === "admin" || ["created", "status_changed", "paid", "rescheduled", "late", "refund", "extra_charge_paid"].includes(e.type))
      .map((e) => ({ type: e.type, from: e.fromStatus, to: e.toStatus, message: e.message, at: e.at, ...(viewer.role === "admin" && { actorRole: e.actorRole, actorId: e.actorId, meta: e.meta }) })),
    lateMinutes: b.lateMinutes,
    completedAt: b.completedAt,
    closedAt: b.closedAt,
    subscriptionId: b.subscriptionId,
    businessId: b.businessId,
    siteId: b.siteId,
  };

  if (isPartnerViewer) {
    return {
      ...base,
      customer: { name: shortName(customer?.name ?? "Customer").replace("Your cleaner", "Customer") },
      payoutFils: myAssignment!.payoutFils,
      myAssignment: { slot: myAssignment!.slot, startedTripAt: myAssignment!.startedTripAt, checkedInAt: myAssignment!.checkedInAt, completedAt: myAssignment!.completedAt },
      rating: rating ? { stars: rating.stars, comment: rating.comment } : null,
    };
  }

  const customerView = {
    ...base,
    price: b.price,
    subtotalFils: b.subtotalFils,
    vatFils: b.vatFils,
    totalFils: b.totalFils,
    paidFils: b.paidFils,
    refundedFils: b.refundedFils,
    paymentMethod: b.paymentMethod,
    paymentStatus: b.paymentStatus,
    holdExpiresAt: b.holdExpiresAt,
    pendingCheckoutUrl: payRows.find((p) => p.state === "pending" && p.checkoutUrl && !p.extraChargeId && !p.tipFils)?.checkoutUrl ?? null,
    /** State of the newest attempt to pay for the booking itself: tells "declined" apart from "still waiting". */
    lastPaymentState: payRows.find((p) => p.kind === "charge" && !p.extraChargeId && !p.tipFils)?.state ?? null,
    rating: rating ? { stars: rating.stars, comment: rating.comment, tipFils: rating.tipFils } : null,
    issues: issueRows,
    cancelQuote: await cancelQuote(ctx, b),
    cancelReason: b.cancelReason,
    cancelFeeFils: b.cancelFeeFils,
  };
  if (viewer.role === "customer") return customerView;

  return {
    ...customerView,
    customer: customer ? { id: customer.id, name: customer.name, phone: customer.phone, email: customer.email } : null,
    payments: payRows.map((p) => ({ id: p.id, kind: p.kind, method: p.method, amountFils: p.amountFils, state: p.state, reference: p.manualReference, reason: p.reason, createdAt: p.createdAt, checkoutUrl: p.state === "pending" ? p.checkoutUrl : null })),
    partnerPayFils: b.partnerPayFils,
    assignmentsHistory: assignments.map((a) => ({ partnerId: a.partnerId, active: a.active, assignedBy: a.assignedBy, createdAt: a.createdAt })),
    createdByRole: b.createdByRole,
    zoneId: b.zoneId,
    preferredPartnerId: b.preferredPartnerId,
  };
}

/** What the website's tracking page may show someone who knows the booking number and phone. */
export async function trackBooking(ctx: AppContext, ref: string, rawPhone: string) {
  const phone = normalizePhone(rawPhone);
  const b = await ctx.db.query.bookings.findFirst({ where: eq(bookings.ref, ref) });
  const owner = b ? await ctx.db.query.users.findFirst({ where: eq(users.id, b.customerId), columns: { phone: true } }) : null;
  // The same answer for a wrong number and a wrong phone, so neither can be guessed.
  if (!b || !phone || owner?.phone !== phone) throw new AppError(404, "not_found", "We couldn't find a booking with that number and phone.");
  const d = await bookingDetail(ctx, b, { role: "customer", id: b.customerId });
  return {
    ref: d.ref,
    status: d.status,
    service: d.service && { nameEn: d.service.nameEn, nameEs: d.service.nameEs },
    startAt: d.startAt,
    durationMin: d.durationMin,
    cleaners: d.cleaners,
    addons: d.addons.map((a) => ({ nameEn: a.nameEn, nameEs: a.nameEs })),
    totalFils: b.totalFils,
    address: { line1: (b.addressSnapshot as { line1?: string }).line1 ?? "", lat: b.lat, lng: b.lng },
    team: d.partners.map((p) => ({ name: p.name, rating: p.rating, jobsDone: p.jobsDone, location: "location" in p ? p.location : null })),
    lateMinutes: d.lateMinutes,
  };
}

/** Short list rows for "My bookings". */
export async function listCustomerBookings(ctx: AppContext, customerId: string, scope: "upcoming" | "past") {
  const upcoming: JobStatus[] = ["requested", "confirmed", "partner_assigned", "on_the_way", "arrived", "in_progress", "rescheduled"];
  const rows = await ctx.db
    .select({ b: bookings, serviceEn: services.nameEn, serviceEs: services.nameEs })
    .from(bookings)
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .where(and(eq(bookings.customerId, customerId), scope === "upcoming" ? inArray(bookings.status, upcoming) : sql`${bookings.status} not in ${upcoming}`))
    .orderBy(scope === "upcoming" ? asc(bookings.startAt) : desc(bookings.startAt))
    .limit(100);
  const ids = rows.map((r) => r.b.id);
  const assigned = ids.length
    ? await ctx.db
        .select({ bookingId: jobAssignments.bookingId, name: users.name })
        .from(jobAssignments)
        .innerJoin(users, eq(users.id, jobAssignments.partnerId))
        .where(and(inArray(jobAssignments.bookingId, ids), eq(jobAssignments.active, true)))
    : [];
  return rows.map(({ b, serviceEn, serviceEs }) => ({
    id: b.id,
    ref: b.ref,
    status: b.status,
    serviceEn,
    serviceEs,
    startAt: b.startAt,
    durationMin: b.durationMin,
    units: b.units,
    address: b.addressSnapshot,
    totalFils: b.totalFils,
    paymentStatus: b.paymentStatus,
    subscriptionId: b.subscriptionId,
    partners: assigned.filter((a) => a.bookingId === b.id).map((a) => shortName(a.name)),
  }));
}

/** Admin phone booking: find the customer by phone, or create them. */
export async function findOrCreateCustomer(ctx: AppContext, rawPhone: string, name?: string | null) {
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new AppError(400, "invalid_phone", "Invalid phone");
  const existing = await ctx.db.query.users.findFirst({ where: and(eq(users.phone, phone), eq(users.role, "customer")) });
  if (existing) {
    if (name && !existing.name) await ctx.db.update(users).set({ name }).where(eq(users.id, existing.id));
    return existing;
  }
  const [created] = await ctx.db.insert(users).values({ role: "customer", phone, name: name ?? null, status: "active" }).returning();
  return created!;
}
