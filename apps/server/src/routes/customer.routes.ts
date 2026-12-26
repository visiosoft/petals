import { quoteSchema } from "./public.routes";
import { Router } from "express";
import { z } from "zod";
import { and, asc, eq } from "drizzle-orm";
import type { AppContext } from "../context";
import { extraCharges, jobAssignments, messages, payments, users } from "../db/schema";
import { AppError } from "../lib/errors";
import { requireAuth } from "../modules/auth/middleware";
import {
  bookingDetail,
  cancelBooking,
  confirmDone,
  createBooking,
  listCustomerBookings,
  rateBooking,
  rescheduleBooking,
  retryPayment,
} from "../modules/bookings/booking.service";
import { getBooking } from "../modules/bookings/booking.state";
import { payFromWallet, startCheckout } from "../modules/money/payment.service";
import { decideExtraCharge } from "../modules/jobs/job.service";
import {
  applyReferralCode,
  deleteAddress,
  ensureReferralCode,
  listAddresses,
  listFavourites,
  myBusinesses,
  referralSummary,
  saveAddress,
  setFavourite,
  walletView,
} from "../modules/customers/customer.service";
import { createIssue, getIssue, issueDetail, chooseResolution, postIssueMessage, listIssues, ISSUE_TYPES } from "../modules/support/issue.service";
import { createSubscription, listSubscriptions, skipVisit, updateSubscription } from "../modules/subscriptions/subscription.service";
import { listNotifications, markAllRead, registerPushToken } from "../modules/notifications/notify";
import { addSite, businessOverview, inviteMember, membership, payInvoiceByCard, removeMember, withinCredit } from "../modules/business/business.service";
import { quote } from "../modules/catalog/catalog.service";

export const addressSchema = z.object({
  label: z.string().trim().max(40).optional(),
  line1: z.string().trim().min(3).max(300),
  area: z.string().trim().max(100).default(""),
  city: z.string().trim().max(60).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  propertyType: z.enum(["apartment", "villa", "office", "warehouse", "other"]).nullable().optional(),
  bedrooms: z.number().int().min(0).max(20).nullable().optional(),
  accessNotes: z.string().trim().max(500).nullable().optional(),
  isDefault: z.boolean().optional(),
});

const bookingSchema = z.object({
  serviceId: z.string().uuid(),
  addressId: z.string().uuid(),
  startAt: z.coerce.date(),
  cleaners: z.number().int().min(1).max(10).optional(),
  durationMin: z.number().int().min(30).max(16 * 60).optional(),
  units: z.number().int().min(1).max(50).optional(),
  bringSupplies: z.boolean().optional(),
  addonIds: z.array(z.string().uuid()).max(20).optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  propertyType: z.string().max(30).nullable().optional(),
  bedrooms: z.number().int().min(0).max(20).nullable().optional(),
  bathrooms: z.number().int().min(0).max(20).nullable().optional(),
  sqft: z.number().int().min(100).max(50000).nullable().optional(),
  extraServices: quoteSchema.shape.extraServices,
  promoCode: z.string().trim().max(40).nullable().optional(),
  preferredPartnerId: z.string().uuid().nullable().optional(),
  frequency: z.enum(["once", "weekly", "biweekly", "monthly"]).default("once"),
  payment: z.enum(["card", "wallet", "invoice"]).default("card"),
  businessId: z.string().uuid().nullable().optional(),
  siteId: z.string().uuid().nullable().optional(),
  returnTo: z.string().url().optional(),
});

async function ownBooking(ctx: AppContext, id: string, customerId: string) {
  const b = await getBooking(ctx, id);
  if (b.customerId === customerId) return b;
  // Business members can see their company's bookings.
  if (b.businessId) {
    await membership(ctx, b.businessId, customerId);
    return b;
  }
  throw new AppError(404, "not_found", "Booking not found");
}

export function customerRoutes(ctx: AppContext): Router {
  const r = Router();
  const auth = requireAuth(ctx, ["customer"]);
  const me = (req: { auth?: { sub: string } }) => req.auth!.sub;

  // ── Profile extras ──
  r.get("/v1/me/summary", auth, async (req, res) => {
    const u = await ctx.db.query.users.findFirst({ where: eq(users.id, me(req)) });
    res.json({
      referralCode: await ensureReferralCode(ctx, me(req)),
      wallet: (await walletView(ctx, me(req))).balanceFils,
      addresses: (await listAddresses(ctx, { userId: me(req) })).length,
      favourites: (await listFavourites(ctx, me(req))).length,
      businesses: await myBusinesses(ctx, me(req)),
      email: u?.email,
    });
  });

  r.patch("/v1/me/email", auth, async (req, res) => {
    const { email } = z.object({ email: z.string().trim().toLowerCase().email().nullable() }).parse(req.body);
    try {
      await ctx.db.update(users).set({ email }).where(eq(users.id, me(req)));
    } catch {
      throw new AppError(409, "email_taken", "That email is used by another account");
    }
    res.status(204).end();
  });

  // ── Addresses ──
  r.get("/v1/me/addresses", auth, async (req, res) => res.json(await listAddresses(ctx, { userId: me(req) })));
  r.post("/v1/me/addresses", auth, async (req, res) => res.status(201).json(await saveAddress(ctx, { userId: me(req) }, addressSchema.parse(req.body))));
  r.put("/v1/me/addresses/:id", auth, async (req, res) => res.json(await saveAddress(ctx, { userId: me(req) }, addressSchema.parse(req.body), req.params.id)));
  r.delete("/v1/me/addresses/:id", auth, async (req, res) => {
    await deleteAddress(ctx, me(req), req.params.id);
    res.status(204).end();
  });

  // ── Bookings ──
  r.post("/v1/bookings", auth, async (req, res) => {
    const input = bookingSchema.parse(req.body);
    if (input.businessId) {
      const m = await membership(ctx, input.businessId, me(req));
      if (m.role === "billing") throw new AppError(403, "forbidden", "Billing members can't book");
      if (m.role === "site_manager" && input.siteId && m.siteIds.length && !m.siteIds.includes(input.siteId)) throw new AppError(403, "forbidden", "Not your site");
      if (input.payment === "invoice") {
        const q = await quote(ctx, { ...input, customerId: me(req) });
        if (!(await withinCredit(ctx, input.businessId, q.totalFils))) throw new AppError(402, "credit_limit", "Your account is over its credit limit. Pay the open invoice or pay by card.");
      }
    }
    if (input.frequency !== "once") {
      // A subscription repeats one service only; refuse rather than silently drop the others.
      if (input.extraServices?.length) throw new AppError(400, "invalid_frequency", "Recurring visits are for one service. Book once, or choose one service.");
      if (input.payment === "invoice") throw new AppError(400, "invalid_payment", "Subscriptions are paid by card or wallet");
      const result = await createSubscription(ctx, me(req), {
        serviceId: input.serviceId,
        addressId: input.addressId,
        frequency: input.frequency,
        firstStartAt: input.startAt,
        durationMin: input.durationMin ?? 120,
        cleaners: input.cleaners ?? 1,
        bringSupplies: input.bringSupplies ?? false,
        addonIds: input.addonIds ?? [],
        notes: input.notes,
        preferredPartnerId: input.preferredPartnerId,
        payment: input.payment as "card" | "wallet",
        returnTo: input.returnTo,
      });
      res.status(201).json({ booking: await bookingDetail(ctx, result.booking, { role: "customer", id: me(req) }), checkoutUrl: result.checkoutUrl, subscriptionId: result.subscription.id });
      return;
    }
    const { booking, checkoutUrl } = await createBooking(ctx, { ...input, customerId: me(req), createdBy: { id: me(req), role: "customer" } });
    res.status(201).json({ booking: await bookingDetail(ctx, booking, { role: "customer", id: me(req) }), checkoutUrl });
  });

  r.get("/v1/bookings", auth, async (req, res) => {
    const scope = z.enum(["upcoming", "past"]).default("upcoming").parse(req.query.scope);
    res.json(await listCustomerBookings(ctx, me(req), scope));
  });

  r.get("/v1/bookings/:id", auth, async (req, res) => {
    const b = await ownBooking(ctx, req.params.id, me(req));
    res.json(await bookingDetail(ctx, b, { role: "customer", id: me(req) }));
  });

  r.post("/v1/bookings/:id/pay", auth, async (req, res) => {
    const b = await ownBooking(ctx, req.params.id, me(req));
    const { returnTo, method } = z.object({ returnTo: z.string().url().optional(), method: z.enum(["card", "wallet"]).default("card") }).parse(req.body ?? {});
    if (method === "wallet") {
      if (b.status !== "requested" || b.paymentStatus !== "unpaid") throw new AppError(409, "not_payable", "This booking doesn't need payment");
      if (!(await payFromWallet(ctx, b))) throw new AppError(400, "wallet_insufficient", "Your wallet doesn't cover this booking");
      res.json({ paid: true });
      return;
    }
    const p = await retryPayment(ctx, b, returnTo);
    res.json({ checkoutUrl: p.checkoutUrl, paymentId: p.id });
  });

  /** New checkout page for an approved extra charge that wasn't paid (page closed or card declined). */
  r.post("/v1/bookings/:id/extra-charges/:chargeId/pay", auth, async (req, res) => {
    const b = await ownBooking(ctx, req.params.id, me(req));
    const { returnTo } = z.object({ returnTo: z.string().url().optional() }).parse(req.body ?? {});
    const ec = await ctx.db.query.extraCharges.findFirst({ where: and(eq(extraCharges.id, req.params.chargeId), eq(extraCharges.bookingId, b.id)) });
    if (!ec || ec.status !== "approved" || b.status === "cancelled") throw new AppError(409, "not_payable", "Nothing to pay for this charge");
    // Reopen a checkout page that is still valid, so the customer can't end up paying on two pages.
    const open = await ctx.db.query.payments.findFirst({ where: and(eq(payments.extraChargeId, ec.id), eq(payments.state, "pending")) });
    if (open?.checkoutUrl && ctx.now().getTime() - open.createdAt.getTime() < 55 * 60_000) {
      res.json({ checkoutUrl: open.checkoutUrl, paymentId: open.id });
      return;
    }
    await ctx.db.update(payments).set({ state: "cancelled" }).where(and(eq(payments.extraChargeId, ec.id), eq(payments.state, "pending")));
    const p = await startCheckout(ctx, { kind: "extra", booking: b, extraChargeId: ec.id }, { amountFils: ec.amountFils + ec.vatFils, expiresAt: new Date(ctx.now().getTime() + 3600_000), returnTo });
    res.json({ checkoutUrl: p.checkoutUrl, paymentId: p.id });
  });

  r.post("/v1/bookings/:id/reschedule", auth, async (req, res) => {
    const b = await ownBooking(ctx, req.params.id, me(req));
    const { startAt } = z.object({ startAt: z.coerce.date() }).parse(req.body);
    const updated = await rescheduleBooking(ctx, b, { id: me(req), role: "customer" }, startAt);
    res.json(await bookingDetail(ctx, updated, { role: "customer", id: me(req) }));
  });

  r.post("/v1/bookings/:id/cancel", auth, async (req, res) => {
    const b = await ownBooking(ctx, req.params.id, me(req));
    const { reason } = z.object({ reason: z.string().trim().min(1).max(200) }).parse(req.body);
    const out = await cancelBooking(ctx, b, { id: me(req), role: "customer" }, { reason });
    res.json({ feeFils: out.feeFils, refundFils: out.refundFils, booking: await bookingDetail(ctx, out.booking, { role: "customer", id: me(req) }) });
  });

  r.post("/v1/bookings/:id/confirm", auth, async (req, res) => {
    const b = await ownBooking(ctx, req.params.id, me(req));
    res.json(await bookingDetail(ctx, await confirmDone(ctx, b, me(req)), { role: "customer", id: me(req) }));
  });

  r.post("/v1/bookings/:id/rating", auth, async (req, res) => {
    const b = await ownBooking(ctx, req.params.id, me(req));
    const input = z
      .object({ stars: z.number().int().min(1).max(5), comment: z.string().trim().max(1000).nullable().optional(), tipFils: z.number().int().min(0).max(100_000).optional(), returnTo: z.string().url().optional() })
      .parse(req.body);
    res.json(await rateBooking(ctx, b, me(req), input));
  });

  r.post("/v1/bookings/:id/extra-charges/:chargeId", auth, async (req, res) => {
    const { approve, returnTo } = z.object({ approve: z.boolean(), returnTo: z.string().url().optional() }).parse(req.body);
    res.json(await decideExtraCharge(ctx, me(req), req.params.id, req.params.chargeId, approve, returnTo));
  });

  // Chat with the cleaner(s) on this booking
  r.get("/v1/bookings/:id/messages", auth, async (req, res) => {
    await ownBooking(ctx, req.params.id, me(req));
    res.json(await ctx.db.select().from(messages).where(eq(messages.bookingId, req.params.id)).orderBy(asc(messages.createdAt)));
  });
  r.post("/v1/bookings/:id/messages", auth, async (req, res) => {
    const b = await ownBooking(ctx, req.params.id, me(req));
    const { body } = z.object({ body: z.string().trim().min(1).max(2000) }).parse(req.body);
    const [m] = await ctx.db.insert(messages).values({ bookingId: b.id, senderId: me(req), senderRole: "customer", body, createdAt: ctx.now() }).returning();
    ctx.bus.emit(`booking:${b.id}`, "message", m);
    const partners = await ctx.db.select({ id: jobAssignments.partnerId }).from(jobAssignments).where(and(eq(jobAssignments.bookingId, b.id), eq(jobAssignments.active, true)));
    for (const p of partners) ctx.bus.emit(`user:${p.id}`, "message", m);
    res.status(201).json(m);
  });

  // ── Issues ──
  r.post("/v1/issues", auth, async (req, res) => {
    const input = z
      .object({ bookingId: z.string().uuid().nullable().optional(), type: z.enum(ISSUE_TYPES), description: z.string().trim().min(5).max(2000), photoKeys: z.array(z.string()).max(6).optional() })
      .parse(req.body);
    const issue = await createIssue(ctx, { id: me(req), role: "customer" }, input);
    res.status(201).json(await issueDetail(ctx, issue, { id: me(req), role: "customer" }));
  });
  r.get("/v1/issues", auth, async (req, res) => res.json(await listIssues(ctx, { customerId: me(req) })));
  r.get("/v1/issues/:id", auth, async (req, res) => res.json(await issueDetail(ctx, await getIssue(ctx, req.params.id), { id: me(req), role: "customer" })));
  r.post("/v1/issues/:id/messages", auth, async (req, res) => {
    const { body } = z.object({ body: z.string().trim().min(1).max(2000) }).parse(req.body);
    res.status(201).json(await postIssueMessage(ctx, await getIssue(ctx, req.params.id), { id: me(req), role: "customer" }, body));
  });
  r.post("/v1/issues/:id/choose", auth, async (req, res) => {
    const { optionId } = z.object({ optionId: z.string() }).parse(req.body);
    const issue = await chooseResolution(ctx, me(req), await getIssue(ctx, req.params.id), optionId);
    res.json(await issueDetail(ctx, issue, { id: me(req), role: "customer" }));
  });

  // ── Subscriptions ──
  r.get("/v1/subscriptions", auth, async (req, res) => res.json(await listSubscriptions(ctx, me(req))));
  r.patch("/v1/subscriptions/:id", auth, async (req, res) => {
    const input = z
      .discriminatedUnion("action", [
        z.object({ action: z.literal("pause"), until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
        z.object({ action: z.literal("resume") }),
        z.object({ action: z.literal("cancel") }),
        z.object({ action: z.literal("change"), dayOfWeek: z.number().int().min(0).max(6).optional(), startTime: z.string().regex(/^\d\d:\d\d$/).optional(), durationMin: z.number().int().min(60).max(600).optional() }),
      ])
      .parse(req.body);
    res.json(await updateSubscription(ctx, me(req), req.params.id, input));
  });
  r.post("/v1/subscriptions/:id/visits/:bookingId/skip", auth, async (req, res) => {
    await skipVisit(ctx, me(req), req.params.id, req.params.bookingId);
    res.status(204).end();
  });

  // ── Wallet, favourites, referrals, notifications ──
  r.get("/v1/me/wallet", auth, async (req, res) => res.json(await walletView(ctx, me(req))));
  r.get("/v1/me/favourites", auth, async (req, res) => res.json(await listFavourites(ctx, me(req))));
  r.put("/v1/me/favourites/:partnerId", auth, async (req, res) => {
    await setFavourite(ctx, me(req), req.params.partnerId, true);
    res.status(204).end();
  });
  r.delete("/v1/me/favourites/:partnerId", auth, async (req, res) => {
    await setFavourite(ctx, me(req), req.params.partnerId, false);
    res.status(204).end();
  });
  r.get("/v1/me/referral", auth, async (req, res) => res.json(await referralSummary(ctx, me(req))));
  r.post("/v1/me/referral", auth, async (req, res) => {
    const { code } = z.object({ code: z.string().trim().min(3).max(20) }).parse(req.body);
    res.json(await applyReferralCode(ctx, me(req), code));
  });

  // ── Business accounts ──
  r.get("/v1/business", auth, async (req, res) => res.json(await myBusinesses(ctx, me(req))));
  r.get("/v1/business/:id", auth, async (req, res) => {
    const m = await membership(ctx, req.params.id, me(req));
    res.json({ myRole: m.role, ...(await businessOverview(ctx, req.params.id, { userId: me(req), role: m.role, siteIds: m.siteIds })) });
  });
  r.post("/v1/business/:id/sites", auth, async (req, res) => {
    const m = await membership(ctx, req.params.id, me(req));
    if (m.role !== "owner") throw new AppError(403, "forbidden", "Only owners can add sites");
    const input = z.object({ name: z.string().trim().min(1).max(100), address: addressSchema, areaM2: z.number().int().positive().optional(), contactName: z.string().max(100).optional(), contactPhone: z.string().max(20).optional() }).parse(req.body);
    res.status(201).json(await addSite(ctx, req.params.id, input));
  });
  r.post("/v1/business/:id/members", auth, async (req, res) => {
    const m = await membership(ctx, req.params.id, me(req));
    if (m.role !== "owner") throw new AppError(403, "forbidden", "Only owners can invite");
    const input = z.object({ phone: z.string(), role: z.enum(["owner", "site_manager", "billing"]), siteIds: z.array(z.string().uuid()).optional() }).parse(req.body);
    res.status(201).json(await inviteMember(ctx, req.params.id, me(req), input));
  });
  r.delete("/v1/business/:id/members/:userId", auth, async (req, res) => {
    const m = await membership(ctx, req.params.id, me(req));
    if (m.role !== "owner") throw new AppError(403, "forbidden", "Only owners can remove members");
    await removeMember(ctx, req.params.id, req.params.userId);
    res.status(204).end();
  });
  r.post("/v1/business/invoices/:invoiceId/pay", auth, async (req, res) => {
    const { returnTo } = z.object({ returnTo: z.string().url().optional() }).parse(req.body ?? {});
    const p = await payInvoiceByCard(ctx, me(req), req.params.invoiceId, returnTo);
    res.json({ checkoutUrl: p.checkoutUrl });
  });

  return r;
}

/** Notifications and push tokens — shared by customers and partners. */
export function notificationRoutes(ctx: AppContext): Router {
  const r = Router();
  const auth = requireAuth(ctx, ["customer", "partner"]);
  r.get("/v1/me/notifications", auth, async (req, res) => res.json(await listNotifications(ctx, req.auth!.sub)));
  r.post("/v1/me/notifications/read", auth, async (req, res) => {
    const { ids } = z.object({ ids: z.array(z.string().uuid()).optional() }).parse(req.body ?? {});
    await markAllRead(ctx, req.auth!.sub, ids);
    res.status(204).end();
  });
  r.post("/v1/me/push-token", auth, async (req, res) => {
    const { token, platform } = z.object({ token: z.string().min(10).max(300), platform: z.enum(["ios", "android", "web"]).optional() }).parse(req.body);
    await registerPushToken(ctx, req.auth!.sub, token, platform);
    res.status(204).end();
  });
  return r;
}

