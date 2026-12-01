import { and, asc, eq, gte, inArray } from "drizzle-orm";
import type { AppContext } from "../../context";
import { bookings, services, subscriptions } from "../../db/schema";
import { AppError } from "../../lib/errors";
import { addDays, dowOf, dubaiParts, fromDubai } from "../../lib/time";
import { createBooking } from "../bookings/booking.service";
import { getBooking, transition } from "../bookings/booking.state";
import { chargeSavedCard, payFromWallet, refundBooking } from "../money/payment.service";
import { notify } from "../notifications/notify";
import { quote } from "../catalog/catalog.service";

const STEP_DAYS = { weekly: 7, biweekly: 14, monthly: 28 } as const;
const HORIZON_DAYS = 14;

export interface SubscriptionInput {
  serviceId: string;
  addressId: string;
  frequency: "weekly" | "biweekly" | "monthly";
  firstStartAt: Date;
  durationMin: number;
  cleaners: number;
  bringSupplies: boolean;
  addonIds: string[];
  notes?: string | null;
  preferredPartnerId?: string | null;
  payment: "card" | "wallet";
  returnTo?: string;
}

/** Starts a subscription: the first visit is paid now (card saved for later visits). */
export async function createSubscription(ctx: AppContext, customerId: string, input: SubscriptionInput) {
  const start = dubaiParts(input.firstStartAt);
  const [sub] = await ctx.db
    .insert(subscriptions)
    .values({
      customerId,
      serviceId: input.serviceId,
      addressId: input.addressId,
      frequency: input.frequency,
      dayOfWeek: start.dow,
      startTime: start.time,
      durationMin: input.durationMin,
      cleaners: input.cleaners,
      bringSupplies: input.bringSupplies,
      addonIds: input.addonIds,
      preferredPartnerId: input.preferredPartnerId ?? null,
      notes: input.notes ?? null,
      generatedUntil: start.date,
      createdAt: ctx.now(),
    })
    .returning();
  const first = await createBooking(ctx, {
    customerId,
    serviceId: input.serviceId,
    addressId: input.addressId,
    startAt: input.firstStartAt,
    cleaners: input.cleaners,
    durationMin: input.durationMin,
    bringSupplies: input.bringSupplies,
    addonIds: input.addonIds,
    notes: input.notes,
    frequency: input.frequency,
    subscriptionId: sub!.id,
    preferredPartnerId: input.preferredPartnerId,
    payment: input.payment,
    saveCard: true,
    createdBy: { id: customerId, role: "customer" },
    returnTo: input.returnTo,
  });
  await generateVisits(ctx, sub!.id);
  return { subscription: sub!, ...first };
}

/** Creates upcoming visits (as bookings) up to two weeks ahead. Runs daily. */
export async function generateVisits(ctx: AppContext, subscriptionId?: string) {
  const subs = await ctx.db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.status, "active"), ...(subscriptionId ? [eq(subscriptions.id, subscriptionId)] : [])));
  const today = dubaiParts(ctx.now()).date;
  const horizon = addDays(today, HORIZON_DAYS);
  let created = 0;
  for (const s of subs) {
    let last = s.generatedUntil ?? today;
    const step = STEP_DAYS[s.frequency];
    let next = addDays(last, step);
    // Keep the weekday if the schedule was changed.
    while (dowOf(next) !== s.dayOfWeek) next = addDays(next, 1);
    while (next <= horizon) {
      if (!s.pausedUntil || next > s.pausedUntil) {
        try {
          await createBooking(ctx, {
            customerId: s.customerId,
            serviceId: s.serviceId,
            addressId: s.addressId,
            startAt: fromDubai(next, s.startTime),
            cleaners: s.cleaners,
            durationMin: s.durationMin,
            bringSupplies: s.bringSupplies,
            addonIds: s.addonIds,
            notes: s.notes,
            frequency: s.frequency,
            subscriptionId: s.id,
            preferredPartnerId: s.preferredPartnerId,
            payment: "deferred",
            createdBy: { role: "system" },
          });
          created++;
        } catch (err) {
          ctx.logger.error({ err, subscriptionId: s.id, date: next }, "could not create subscription visit");
        }
      }
      last = next;
      next = addDays(next, step);
    }
    await ctx.db.update(subscriptions).set({ generatedUntil: last }).where(eq(subscriptions.id, s.id));
  }
  return created;
}

/** Job, 48 h before a visit: wallet first, then the saved card. */
export async function chargeVisitJob(ctx: AppContext, payload: Record<string, unknown>) {
  const b = await ctx.db.query.bookings.findFirst({ where: eq(bookings.id, payload.bookingId as string) });
  if (!b || b.status !== "requested" || b.paymentStatus !== "unpaid") return;
  if (await payFromWallet(ctx, b)) return;
  if (await chargeSavedCard(ctx, b)) return;
  await notify(ctx, b.customerId, "subscription_payment_failed", { when: b.startAt }, { bookingId: b.id });
}

export async function listSubscriptions(ctx: AppContext, customerId: string) {
  const subs = await ctx.db
    .select({ s: subscriptions, serviceEn: services.nameEn, serviceEs: services.nameEs })
    .from(subscriptions)
    .innerJoin(services, eq(services.id, subscriptions.serviceId))
    .where(eq(subscriptions.customerId, customerId));
  const visits = subs.length
    ? await ctx.db
        .select()
        .from(bookings)
        .where(and(inArray(bookings.subscriptionId, subs.map((x) => x.s.id)), gte(bookings.startAt, ctx.now())))
        .orderBy(asc(bookings.startAt))
    : [];
  return Promise.all(
    subs.map(async ({ s, serviceEn, serviceEs }) => {
      const q = await quote(ctx, {
        serviceId: s.serviceId,
        cleaners: s.cleaners,
        durationMin: s.durationMin,
        bringSupplies: s.bringSupplies,
        addonIds: s.addonIds,
        startAt: fromDubai(addDays(dubaiParts(ctx.now()).date, 1), s.startTime),
        frequency: s.frequency,
      }).catch(() => null);
      return {
        ...s,
        serviceEn,
        serviceEs,
        pricePerVisitFils: q?.totalFils ?? null,
        savingPerVisitFils: q ? -q.lines.filter((l) => l.kind === "discount").reduce((t, l) => t + l.amountFils, 0) : null,
        upcoming: visits
          .filter((v) => v.subscriptionId === s.id)
          .slice(0, 6)
          .map((v) => ({ bookingId: v.id, ref: v.ref, startAt: v.startAt, status: v.status, paymentStatus: v.paymentStatus })),
      };
    }),
  );
}

async function ownSub(ctx: AppContext, customerId: string, id: string) {
  const s = await ctx.db.query.subscriptions.findFirst({ where: eq(subscriptions.id, id) });
  if (!s || s.customerId !== customerId) throw new AppError(404, "not_found", "Subscription not found");
  return s;
}

/** Skip one visit — free; anything already paid is refunded in full. */
export async function skipVisit(ctx: AppContext, customerId: string, subscriptionId: string, bookingId: string) {
  await ownSub(ctx, customerId, subscriptionId);
  const b = await getBooking(ctx, bookingId);
  if (b.subscriptionId !== subscriptionId) throw new AppError(404, "not_found", "Visit not found");
  if (!["requested", "confirmed", "partner_assigned", "rescheduled"].includes(b.status)) throw new AppError(409, "cannot_skip", "Too late to skip this visit");
  await transition(ctx, b.id, "cancelled", { id: customerId, role: "customer" }, { message: "Skipped by customer", set: { cancelReason: "Skipped (subscription)", cancelledByRole: "customer" } });
  const paid = b.paidFils - b.refundedFils;
  if (paid > 0) await refundBooking(ctx, b.id, paid, { reason: "Skipped visit", actor: { id: customerId, role: "system" } });
}

export async function updateSubscription(
  ctx: AppContext,
  customerId: string,
  id: string,
  input: { action: "pause"; until: string } | { action: "resume" } | { action: "cancel" } | { action: "change"; dayOfWeek?: number; startTime?: string; durationMin?: number },
) {
  const s = await ownSub(ctx, customerId, id);
  if (s.status === "cancelled") throw new AppError(409, "subscription_cancelled", "This subscription is cancelled");
  const futureVisits = await ctx.db
    .select()
    .from(bookings)
    .where(and(eq(bookings.subscriptionId, id), gte(bookings.startAt, ctx.now()), inArray(bookings.status, ["requested", "confirmed", "partner_assigned", "rescheduled"])));

  if (input.action === "pause") {
    const max = addDays(dubaiParts(ctx.now()).date, 56);
    if (input.until > max) throw new AppError(400, "pause_too_long", "Pause for up to 8 weeks");
    await ctx.db.update(subscriptions).set({ status: "active", pausedUntil: input.until }).where(eq(subscriptions.id, id));
    for (const v of futureVisits.filter((v) => dubaiParts(v.startAt).date <= input.until)) await skipVisit(ctx, customerId, id, v.id);
  } else if (input.action === "resume") {
    await ctx.db.update(subscriptions).set({ status: "active", pausedUntil: null }).where(eq(subscriptions.id, id));
  } else if (input.action === "cancel") {
    await ctx.db.update(subscriptions).set({ status: "cancelled" }).where(eq(subscriptions.id, id));
    for (const v of futureVisits) {
      if (v.paymentStatus === "unpaid") await skipVisit(ctx, customerId, id, v.id);
    }
  } else {
    await ctx.db
      .update(subscriptions)
      .set({
        ...(input.dayOfWeek != null && { dayOfWeek: input.dayOfWeek }),
        ...(input.startTime && { startTime: input.startTime }),
        ...(input.durationMin && { durationMin: input.durationMin }),
        generatedUntil: dubaiParts(ctx.now()).date,
      })
      .where(eq(subscriptions.id, id));
    // Unpaid future visits are recreated on the new schedule.
    for (const v of futureVisits.filter((v) => v.paymentStatus === "unpaid")) await skipVisit(ctx, customerId, id, v.id);
    await generateVisits(ctx, id);
  }
  return ctx.db.query.subscriptions.findFirst({ where: eq(subscriptions.id, id) });
}

