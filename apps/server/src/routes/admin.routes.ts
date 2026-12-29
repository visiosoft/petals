import { Router, type Request } from "express";
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { ADMIN_ROLES, createAdminSchema, JOB_STATUSES, REFUND_LIMIT_FILS, normalizePhone, type AdminRole, type JobStatus } from "@petals/shared";
import type { AppContext } from "../context";
import { bookings, consultationRequests, invoices, users } from "../db/schema";
import { AppError } from "../lib/errors";
import { addDays, fromLocal } from "../lib/time";
import { changeOwnEmail, changeOwnPassword, setOwnTwoFactor } from "../modules/auth/admin.service";
import { googleConnectUrl, googleMailDisconnect, googleMailStatus } from "../modules/integrations/google-mail";
import { requireAuth, requirePermission } from "../modules/auth/middleware";
import { bookingDetail, cancelBooking, createBooking, findOrCreateCustomer, rescheduleBooking, retryPayment } from "../modules/bookings/booking.service";
import { getBooking, logEvent, transition } from "../modules/bookings/booking.state";
import { quote, quoteToJson } from "../modules/catalog/catalog.service";
import { adminCatalog, deleteStaff, deleteTimeRule, inviteStaff, listAudit, listPromotions, listStaff, saveAddon, savePromotion, saveService, saveTimeRule, saveZone, updateStaff } from "../modules/catalog/catalog.admin";
import { affiliateDetail, listAffiliates, recordAffiliatePayout, saveAffiliate } from "../modules/affiliates/affiliate.service";
import { assignPartner, broadcastOffer, rankCandidates, unassignPartner } from "../modules/dispatch/dispatch.service";
import { markPaid, refundBooking } from "../modules/money/payment.service";
import { financeSummary, listPayouts, listTransactions, partnerBalances, recordPayout, toCsv } from "../modules/money/finance.service";
import {
  addPartnerBonus,
  addPartnerDeduction,
  addStrike,
  adminPartnerDetail,
  adminPartnerList,
  closeSos,
  revealBankAccount,
  addPartner,
  DOCUMENT_TYPES,
  officeAddDocument,
  officeUpdatePartner,
  reviewApplication,
  setSuspended,
} from "../modules/partners/partner.service";
import { addStaffNote, adminCustomerDetail, adminCustomerList, adminWalletCredit, listAddresses, saveAddress } from "../modules/customers/customer.service";
import { escalateIssue, getIssue, issueDetail, listIssues, offerResolutions, postIssueMessage, resolveIssue, supportCounts } from "../modules/support/issue.service";
import { adminBookingList, audienceUsers, liveAlerts, liveBoard, partnerTrail, listBroadcasts, overview, reports, scheduleBroadcast } from "../modules/reports/reports.service";
import { getAllSettings, setSetting, settingsSchemas, type SettingsKey } from "../modules/settings/settings.service";
import {
  addSite,
  adminBusinessList,
  businessOverview,
  createBusiness,
  createContract,
  generateInvoices,
  inviteMember,
  markInvoicePaid,
  setContractStatus,
  updateBusiness,
} from "../modules/business/business.service";
import { addressSchema } from "./customer.routes";
import { quoteSchema } from "./public.routes";

const admin = (req: Request) => ({ id: req.auth!.sub, adminRole: req.auth!.adminRole! as AdminRole });
const csvList = z.preprocess((v) => (typeof v === "string" && v ? v.split(",") : Array.isArray(v) ? v : undefined), z.array(z.string()).optional());
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const month = z.string().regex(/^\d{4}-\d{2}$/).optional();

export function adminRoutes(ctx: AppContext): Router {
  const r = Router();
  r.use("/v1/admin", (req, res, next) => (req.path.startsWith("/auth/") ? next("router") : next()));
  r.use("/v1/admin", requireAuth(ctx, ["admin"]));

  // ── Dashboards ──
  r.get("/v1/admin/overview", async (req, res) => res.json({ ...(await overview(ctx, req.query.zoneId as string | undefined)), support: await supportCounts(ctx) }));
  r.get("/v1/admin/live", async (req, res) => res.json(await liveBoard(ctx, req.query.zoneId as string | undefined)));
  r.get("/v1/admin/partners/:id/trail", async (req, res) => res.json(await partnerTrail(ctx, z.string().uuid().parse(req.params.id))));
  r.get("/v1/admin/alerts", async (_req, res) => res.json(await liveAlerts(ctx)));
  r.get("/v1/admin/reports", async (req, res) => {
    const q = z.object({ months: z.coerce.number().int().min(2).max(24).default(6), zoneId: z.string().uuid().optional() }).parse(req.query);
    res.json(await reports(ctx, q));
  });

  // ── Bookings ──
  const listQuery = z.object({
    status: csvList,
    zoneIds: csvList,
    serviceIds: csvList,
    from: dateOnly.optional(),
    to: dateOnly.optional(),
    q: z.string().max(100).optional(),
    customerId: z.string().uuid().optional(),
    partnerId: z.string().uuid().optional(),
    businessId: z.string().uuid().optional(),
    page: z.coerce.number().int().min(1).optional(),
    pageSize: z.coerce.number().int().min(1).max(200).optional(),
  });
  const parseList = (req: Request) => {
    const q = listQuery.parse(req.query);
    return { ...q, from: q.from ? fromLocal(q.from) : undefined, to: q.to ? fromLocal(addDays(q.to, 1)) : undefined };
  };
  r.get("/v1/admin/bookings", async (req, res) => res.json(await adminBookingList(ctx, parseList(req))));
  r.get("/v1/admin/bookings/export.csv", async (req, res) => {
    const out = await adminBookingList(ctx, { ...parseList(req), page: 1, pageSize: 200 });
    res.type("text/csv").attachment("bookings.csv").send(
      toCsv(out.rows.map((b) => ({ ref: b.ref, startAt: b.startAt, customer: b.customer, phone: b.phone, service: b.serviceEn, area: b.area, partners: b.partners.join(" + "), status: b.status, payment: b.paymentMethod, paymentStatus: b.paymentStatus, totalUsd: (b.totalFils / 100).toFixed(2) }))),
    );
  });
  r.get("/v1/admin/bookings/:id", async (req, res) => res.json(await bookingDetail(ctx, await getBooking(ctx, req.params.id), { role: "admin", id: req.auth!.sub })));

  r.post("/v1/admin/quote", async (req, res) => {
    const input = quoteSchema.extend({ manualDiscountFils: z.number().int().min(0).optional(), customerId: z.string().uuid().optional() }).parse(req.body);
    res.json(quoteToJson(await quote(ctx, input)));
  });

  /** Phone booking (design: Admin › New phone booking). */
  r.post("/v1/admin/bookings", requirePermission("bookings.edit"), async (req, res) => {
    const input = z
      .object({
        customer: z.object({ phone: z.string(), name: z.string().trim().max(120).optional() }),
        addressId: z.string().uuid().optional(),
        address: addressSchema.optional(),
        serviceId: z.string().uuid(),
        startAt: z.coerce.date(),
        cleaners: z.number().int().min(1).max(10).optional(),
        durationMin: z.number().int().min(30).max(16 * 60).optional(),
        units: z.number().int().min(1).max(50).optional(),
        bringSupplies: z.boolean().optional(),
        addonIds: z.array(z.string().uuid()).optional(),
        notes: z.string().max(1000).nullable().optional(),
        propertyType: z.string().max(30).nullable().optional(),
        bedrooms: z.number().int().min(0).max(20).nullable().optional(),
        bathrooms: z.number().int().min(0).max(20).nullable().optional(),
        sqft: z.number().int().min(100).max(100_000).nullable().optional(),
        promoCode: z.string().max(40).nullable().optional(),
        payment: z.enum(["link", "cash", "invoice", "wallet"]),
        businessId: z.string().uuid().nullable().optional(),
        siteId: z.string().uuid().nullable().optional(),
        manualDiscountFils: z.number().int().min(0).optional(),
        manualDiscountReason: z.string().max(200).optional(),
        preferredPartnerId: z.string().uuid().nullable().optional(),
      })
      .parse(req.body);
    if (input.manualDiscountFils && !input.manualDiscountReason) throw new AppError(400, "reason_required", "A manual discount needs a reason");
    const customer = await findOrCreateCustomer(ctx, input.customer.phone, input.customer.name);
    let addressId = input.addressId;
    if (!addressId) {
      if (!input.address) throw new AppError(400, "address_required", "Pick or enter an address");
      addressId = (await saveAddress(ctx, { userId: customer.id }, input.address)).id;
    }
    const { booking, checkoutUrl } = await createBooking(ctx, { ...input, addressId, customerId: customer.id, createdBy: { id: req.auth!.sub, role: "admin" } });
    res.status(201).json({ booking: await bookingDetail(ctx, booking, { role: "admin", id: req.auth!.sub }), checkoutUrl });
  });

  r.post("/v1/admin/bookings/:id/payment-link", requirePermission("bookings.edit"), async (req, res) => {
    const b = await getBooking(ctx, req.params.id);
    const p = await retryPayment(ctx, b);
    const customer = await ctx.db.query.users.findFirst({ where: eq(users.id, b.customerId) });
    if (customer?.phone) await ctx.sms.send(customer.phone, `Petals: pay $${((b.totalFils - b.paidFils) / 100).toFixed(2)} for booking ${b.ref} here: ${p.checkoutUrl}`);
    await logEvent(ctx, b.id, "payment_link_sent", { id: req.auth!.sub, role: "admin" }, { message: "Payment link sent by SMS" });
    res.json({ checkoutUrl: p.checkoutUrl });
  });
  r.post("/v1/admin/bookings/:id/mark-paid", async (req, res) => {
    const input = z
      .object({ method: z.enum(["cash", "bank_transfer", "invoice"]), amountFils: z.number().int().positive().optional(), reference: z.string().max(100).optional(), proofKey: z.string().optional(), note: z.string().max(500).optional(), collectedByPartnerId: z.string().uuid().optional() })
      .parse(req.body);
    const b = await markPaid(ctx, admin(req), req.params.id, input);
    res.json(await bookingDetail(ctx, b!, { role: "admin", id: req.auth!.sub }));
  });
  r.post("/v1/admin/bookings/:id/refund", async (req, res) => {
    const input = z.object({ amountFils: z.number().int().positive(), reason: z.string().trim().min(3).max(300), destination: z.enum(["original", "wallet"]).default("original") }).parse(req.body);
    const a = admin(req);
    res.json(await refundBooking(ctx, req.params.id, input.amountFils, { reason: input.reason, destination: input.destination, actor: { id: a.id, role: "admin", adminRole: a.adminRole } }));
  });
  r.post("/v1/admin/bookings/:id/cancel", requirePermission("bookings.edit"), async (req, res) => {
    const { reason, waiveFee } = z.object({ reason: z.string().trim().min(3).max(300), waiveFee: z.boolean().default(false) }).parse(req.body);
    const out = await cancelBooking(ctx, await getBooking(ctx, req.params.id), { id: req.auth!.sub, role: "admin", adminRole: admin(req).adminRole }, { reason, waiveFee });
    res.json({ feeFils: out.feeFils, refundFils: out.refundFils });
  });
  r.post("/v1/admin/bookings/:id/reschedule", requirePermission("bookings.edit"), async (req, res) => {
    const { startAt } = z.object({ startAt: z.coerce.date() }).parse(req.body);
    const b = await rescheduleBooking(ctx, await getBooking(ctx, req.params.id), { id: req.auth!.sub, role: "admin" }, startAt);
    res.json(await bookingDetail(ctx, b, { role: "admin", id: req.auth!.sub }));
  });
  r.post("/v1/admin/bookings/:id/status", requirePermission("bookings.edit"), async (req, res) => {
    const { to, reason } = z.object({ to: z.enum(JOB_STATUSES), reason: z.string().trim().min(3).max(300) }).parse(req.body);
    const b = await transition(ctx, req.params.id, to as JobStatus, { id: req.auth!.sub, role: "admin" }, { message: reason });
    res.json(await bookingDetail(ctx, b, { role: "admin", id: req.auth!.sub }));
  });
  r.post("/v1/admin/bookings/:id/notes", async (req, res) => {
    const { body } = z.object({ body: z.string().trim().min(1).max(1000) }).parse(req.body);
    await logEvent(ctx, req.params.id, "note", { id: req.auth!.sub, role: "admin" }, { message: body });
    res.status(201).json({ ok: true });
  });

  // ── Dispatch ──
  r.get("/v1/admin/bookings/:id/candidates", async (req, res) => {
    const b = await getBooking(ctx, req.params.id);
    res.json(await rankCandidates(ctx, b, { includeDeclined: true }));
  });
  r.post("/v1/admin/bookings/:id/assign", requirePermission("dispatch.assign"), async (req, res) => {
    const { partnerId, slot } = z.object({ partnerId: z.string().uuid(), slot: z.number().int().min(1).optional() }).parse(req.body);
    await assignPartner(ctx, req.params.id, partnerId, { by: "admin", adminId: req.auth!.sub, slot });
    res.json(await bookingDetail(ctx, await getBooking(ctx, req.params.id), { role: "admin", id: req.auth!.sub }));
  });
  r.post("/v1/admin/bookings/:id/unassign", requirePermission("dispatch.assign"), async (req, res) => {
    const { partnerId, reason } = z.object({ partnerId: z.string().uuid(), reason: z.string().trim().min(3).max(300) }).parse(req.body);
    await unassignPartner(ctx, req.params.id, partnerId, { id: req.auth!.sub, role: "admin" }, reason);
    res.json(await bookingDetail(ctx, await getBooking(ctx, req.params.id), { role: "admin", id: req.auth!.sub }));
  });
  r.post("/v1/admin/bookings/:id/broadcast", requirePermission("dispatch.assign"), async (req, res) => {
    res.json({ offered: await broadcastOffer(ctx, req.params.id, req.auth!.sub) });
  });

  // ── Settings (dispatch rules, cancellation policy, plans…) ──
  r.get("/v1/admin/settings", async (_req, res) => res.json(await getAllSettings(ctx)));
  r.put("/v1/admin/settings/:key", async (req, res) => {
    const key = z.enum(Object.keys(settingsSchemas) as [SettingsKey, ...SettingsKey[]]).parse(req.params.key);
    const a = admin(req);
    const allowed = key === "dispatch" ? ["ops", "super_admin"] : ["super_admin"];
    if (!allowed.includes(a.adminRole)) throw new AppError(403, "forbidden", "Your role can't change this setting");
    res.json(await setSetting(ctx, key, req.body, a.id));
  });

  // ── Customers ──
  r.get("/v1/admin/customers", async (req, res) => {
    const q = z.object({ q: z.string().max(100).optional(), page: z.coerce.number().int().min(1).default(1) }).parse(req.query);
    res.json(await adminCustomerList(ctx, q.q, 50, (q.page - 1) * 50));
  });
  r.get("/v1/admin/customers/lookup", async (req, res) => {
    const { phone } = z.object({ phone: z.string() }).parse(req.query);
    const e164 = normalizePhone(phone);
    const u = e164 ? await ctx.db.query.users.findFirst({ where: and(eq(users.phone, e164), eq(users.role, "customer")) }) : null;
    if (!u) return res.json(null);
    const past = await ctx.db.select({ id: bookings.id }).from(bookings).where(eq(bookings.customerId, u.id));
    res.json({ id: u.id, name: u.name, phone: u.phone, locale: u.locale, pastBookings: past.length, addresses: await listAddresses(ctx, { userId: u.id }) });
  });
  r.get("/v1/admin/customers/:id", async (req, res) => res.json(await adminCustomerDetail(ctx, req.params.id)));
  r.post("/v1/admin/customers/:id/notes", async (req, res) => {
    const { body } = z.object({ body: z.string().trim().min(1).max(1000) }).parse(req.body);
    res.status(201).json(await addStaffNote(ctx, req.auth!.sub, "customer", req.params.id, body));
  });
  r.post("/v1/admin/customers/:id/wallet-credit", async (req, res) => {
    const { amountFils, reason } = z.object({ amountFils: z.number().int().positive(), reason: z.string().trim().min(3).max(200) }).parse(req.body);
    await adminWalletCredit(ctx, admin(req), req.params.id, amountFils, reason);
    res.status(201).json({ ok: true });
  });
  r.post("/v1/admin/customers/:id/addresses", async (req, res) => res.status(201).json(await saveAddress(ctx, { userId: req.params.id }, addressSchema.parse(req.body))));

  // ── Business accounts ──
  r.get("/v1/admin/businesses", async (_req, res) => res.json(await adminBusinessList(ctx)));
  r.post("/v1/admin/businesses", async (req, res) => {
    const input = z
      .object({ name: z.string().trim().min(2).max(120), trn: z.string().max(30).optional(), billingEmail: z.string().email().optional(), creditLimitFils: z.number().int().min(0).optional(), paymentTermsDays: z.number().int().min(0).max(120).optional(), owner: z.object({ phone: z.string(), name: z.string().trim().min(1) }) })
      .parse(req.body);
    res.status(201).json(await createBusiness(ctx, req.auth!.sub, input));
  });
  r.get("/v1/admin/businesses/:id", async (req, res) => res.json(await businessOverview(ctx, req.params.id)));
  r.patch("/v1/admin/businesses/:id", async (req, res) => {
    const input = z.object({ name: z.string(), trn: z.string(), billingEmail: z.string().email(), creditLimitFils: z.number().int().min(0), paymentTermsDays: z.number().int().min(0), notes: z.string() }).partial().parse(req.body);
    res.json(await updateBusiness(ctx, req.params.id, input));
  });
  r.post("/v1/admin/businesses/:id/sites", async (req, res) => {
    const input = z.object({ name: z.string().trim().min(1).max(100), address: addressSchema, areaM2: z.number().int().positive().optional(), contactName: z.string().max(100).optional(), contactPhone: z.string().max(20).optional() }).parse(req.body);
    res.status(201).json(await addSite(ctx, req.params.id, input));
  });
  r.post("/v1/admin/businesses/:id/members", async (req, res) => {
    const input = z.object({ phone: z.string(), role: z.enum(["owner", "site_manager", "billing"]), siteIds: z.array(z.string().uuid()).optional() }).parse(req.body);
    res.status(201).json(await inviteMember(ctx, req.params.id, req.auth!.sub, input));
  });
  r.post("/v1/admin/businesses/:id/contracts", async (req, res) => {
    const input = z
      .object({
        siteId: z.string().uuid(),
        serviceId: z.string().uuid(),
        description: z.string().trim().min(3).max(300),
        schedule: z.object({ days: z.array(z.number().int().min(0).max(6)).min(1), startTime: z.string().regex(/^\d\d:\d\d$/), durationMin: z.number().int().min(60).max(720), cleaners: z.number().int().min(1).max(10), bringSupplies: z.boolean() }),
        visitPriceFils: z.number().int().positive(),
        startsOn: dateOnly,
        endsOn: dateOnly,
      })
      .parse(req.body);
    res.status(201).json(await createContract(ctx, req.auth!.sub, { ...input, businessId: req.params.id }));
  });
  r.patch("/v1/admin/contracts/:id", async (req, res) => {
    const { status } = z.object({ status: z.enum(["active", "paused", "ended"]) }).parse(req.body);
    res.json(await setContractStatus(ctx, req.params.id, status));
  });
  r.get("/v1/admin/invoices", async (_req, res) => res.json(await ctx.db.select().from(invoices).orderBy(desc(invoices.createdAt)).limit(200)));
  r.post("/v1/admin/invoices/generate", requirePermission("payouts.record"), async (req, res) => {
    const input = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), businessId: z.string().uuid().optional() }).parse(req.body);
    res.json(await generateInvoices(ctx, input.month, input.businessId));
  });
  r.post("/v1/admin/invoices/:id/mark-paid", requirePermission("payouts.record"), async (req, res) => {
    const { reference } = z.object({ reference: z.string().trim().min(2).max(100) }).parse(req.body);
    res.json(await markInvoicePaid(ctx, req.auth!.sub, req.params.id, reference));
  });

  // ── Partners ──
  r.get("/v1/admin/partners", async (req, res) => {
    const q = z.object({ filter: z.enum(["all", "queue", "suspended", "expiring"]).default("all"), q: z.string().max(100).optional() }).parse(req.query);
    res.json(await adminPartnerList(ctx, q.filter, q.q));
  });
  r.post("/v1/admin/partners", requirePermission("partners.approve"), async (req, res) => {
    const input = z.object({ name: z.string().trim().min(1).max(120), phone: z.string().max(30), locale: z.enum(["en", "es"]).default("en") }).parse(req.body);
    res.status(201).json(await addPartner(ctx, admin(req), input));
  });
  // Office sign-up: details and documents for a cleaner who brings their paperwork in.
  r.put("/v1/admin/partners/:id/profile", requirePermission("partners.approve"), async (req, res) => {
    const input = z
      .object({ fullName: z.string().trim().min(1).max(120), dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), homeArea: z.string().trim().max(120), skills: z.array(z.string().max(60)).max(50), zoneIds: z.array(z.string().uuid()).max(100) })
      .partial()
      .parse(req.body);
    res.json(await officeUpdatePartner(ctx, admin(req), z.string().uuid().parse(req.params.id), input));
  });
  r.post("/v1/admin/partners/:id/documents", requirePermission("partners.approve"), async (req, res) => {
    const input = z.object({ type: z.enum(DOCUMENT_TYPES), fileKey: z.string().max(300), expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() }).parse(req.body);
    res.status(201).json(await officeAddDocument(ctx, admin(req), z.string().uuid().parse(req.params.id), input));
  });
  r.get("/v1/admin/partners/:id", async (req, res) => res.json(await adminPartnerDetail(ctx, req.params.id)));
  r.post("/v1/admin/partners/:id/review", requirePermission("partners.approve"), async (req, res) => {
    const input = z
      .object({ decision: z.enum(["approve", "request_changes", "reject"]), note: z.string().max(1000).optional(), rejectedDocuments: z.array(z.object({ id: z.string().uuid(), reason: z.string().max(200) })).optional(), tier: z.enum(["bronze", "silver", "gold"]).optional() })
      .parse(req.body);
    await reviewApplication(ctx, admin(req), req.params.id, input);
    res.json(await adminPartnerDetail(ctx, req.params.id));
  });
  r.post("/v1/admin/partners/:id/strikes", requirePermission("partners.approve"), async (req, res) => {
    const { reason, bookingId } = z.object({ reason: z.string().trim().min(3).max(300), bookingId: z.string().uuid().optional() }).parse(req.body);
    res.status(201).json(await addStrike(ctx, req.auth!.sub, req.params.id, reason, bookingId));
  });
  r.post("/v1/admin/partners/:id/suspend", requirePermission("partners.approve"), async (req, res) => {
    const { suspended, reason } = z.object({ suspended: z.boolean(), reason: z.string().max(300).optional() }).parse(req.body);
    await setSuspended(ctx, req.auth!.sub, req.params.id, suspended, reason);
    res.status(204).end();
  });
  r.post("/v1/admin/partners/:id/notes", async (req, res) => {
    const { body } = z.object({ body: z.string().trim().min(1).max(1000) }).parse(req.body);
    res.status(201).json(await addStaffNote(ctx, req.auth!.sub, "partner", req.params.id, body));
  });
  r.post("/v1/admin/partners/:id/adjustments", requirePermission("payouts.record"), async (req, res) => {
    const input = z.object({ kind: z.enum(["bonus", "deduction"]), amountFils: z.number().int().positive(), reason: z.string().trim().min(3).max(300), bookingId: z.string().uuid().optional() }).parse(req.body);
    const row = input.kind === "bonus" ? await addPartnerBonus(ctx, req.auth!.sub, req.params.id, input.amountFils, input.reason) : await addPartnerDeduction(ctx, req.auth!.sub, req.params.id, input.amountFils, input.reason, input.bookingId);
    res.status(201).json(row);
  });
  r.get("/v1/admin/partners/:id/bank", async (req, res) => res.json(await revealBankAccount(ctx, req.params.id, admin(req))));

  // ── Services and pricing ──
  r.get("/v1/admin/catalog", async (_req, res) => res.json(await adminCatalog(ctx)));
  const serviceSchema = z.object({
    slug: z.string().regex(/^[a-z0-9-]+$/),
    category: z.enum(["home", "business"]),
    nameEn: z.string().min(1),
    nameEs: z.string().min(1),
    descriptionEn: z.string().optional(),
    descriptionEs: z.string().optional(),
    pricingModel: z.enum(["hourly", "per_unit"]).optional(),
    rateFils: z.number().int().positive(),
    unitLabelEn: z.string().nullable().optional(),
    unitLabelEs: z.string().nullable().optional(),
    minutesPerUnit: z.number().int().positive().nullable().optional(),
    suppliesPerHourFils: z.number().int().min(0).optional(),
    minHours: z.number().int().min(1).optional(),
    maxHours: z.number().int().min(1).optional(),
    maxCleaners: z.number().int().min(1).optional(),
    partnerPayFils: z.number().int().min(0).optional(),
    partnerShareBps: z.number().int().min(0).max(10_000).optional(),
    checklist: z.array(z.object({ room: z.string().trim().min(1).max(60), tasks: z.array(z.string().trim().min(1).max(120)).max(60), off: z.array(z.string()).optional() })).max(30).optional(),
    active: z.boolean().optional(),
    sortOrder: z.number().int().optional(),
  });
  const pricing = requirePermission("pricing.edit");
  r.post("/v1/admin/services", pricing, async (req, res) => res.status(201).json(await saveService(ctx, admin(req), serviceSchema.parse(req.body))));
  r.put("/v1/admin/services/:id", pricing, async (req, res) => res.json(await saveService(ctx, admin(req), serviceSchema.parse(req.body), req.params.id)));
  const addonSchema = z.object({ serviceId: z.string().uuid(), nameEn: z.string().min(1), nameEs: z.string().min(1), priceFils: z.number().int().min(0), extraMinutes: z.number().int().min(0).optional(), partnerShareFils: z.number().int().min(0).optional(), onSiteOnly: z.boolean().optional(), active: z.boolean().optional(), sortOrder: z.number().int().optional() });
  r.post("/v1/admin/addons", pricing, async (req, res) => res.status(201).json(await saveAddon(ctx, admin(req), addonSchema.parse(req.body))));
  r.put("/v1/admin/addons/:id", pricing, async (req, res) => res.json(await saveAddon(ctx, admin(req), addonSchema.parse(req.body), req.params.id)));
  const ruleSchema = z.object({ serviceId: z.string().uuid().nullable().optional(), name: z.string().min(1).max(60), days: z.array(z.number().int().min(0).max(6)).optional(), startTime: z.string().regex(/^\d\d:\d\d$/), endTime: z.string().regex(/^\d\d:\d\d$/), pctBps: z.number().int().min(-9000).max(10_000), seasonFrom: dateOnly.nullable().optional(), seasonTo: dateOnly.nullable().optional(), active: z.boolean().optional() });
  r.post("/v1/admin/time-rules", pricing, async (req, res) => res.status(201).json(await saveTimeRule(ctx, admin(req), ruleSchema.parse(req.body))));
  r.put("/v1/admin/time-rules/:id", pricing, async (req, res) => res.json(await saveTimeRule(ctx, admin(req), ruleSchema.parse(req.body), req.params.id)));
  r.delete("/v1/admin/time-rules/:id", pricing, async (req, res) => {
    await deleteTimeRule(ctx, admin(req), req.params.id);
    res.status(204).end();
  });
  const zoneSchema = z.object({ slug: z.string().regex(/^[a-z0-9-]+$/), nameEn: z.string().min(1), nameEs: z.string().min(1), lat: z.number(), lng: z.number(), radiusKm: z.number().positive().optional(), active: z.boolean().optional() });
  r.post("/v1/admin/zones", pricing, async (req, res) => res.status(201).json(await saveZone(ctx, admin(req), zoneSchema.parse(req.body))));
  r.put("/v1/admin/zones/:id", pricing, async (req, res) => res.json(await saveZone(ctx, admin(req), zoneSchema.parse(req.body), req.params.id)));

  // ── Website consultation requests ──
  r.get("/v1/admin/consultations", async (_req, res) => res.json(await ctx.db.select().from(consultationRequests).orderBy(desc(consultationRequests.createdAt)).limit(200)));
  r.patch("/v1/admin/consultations/:id", async (req, res) => {
    const input = z.object({ status: z.enum(["new", "contacted", "done"]), handledNote: z.string().trim().max(500).nullable().optional() }).parse(req.body);
    const [row] = await ctx.db.update(consultationRequests).set(input).where(eq(consultationRequests.id, req.params.id)).returning();
    if (!row) throw new AppError(404, "not_found", "Request not found");
    res.json(row);
  });

  // ── Promotions and broadcasts ──
  r.get("/v1/admin/promotions", async (_req, res) => res.json(await listPromotions(ctx)));
  const promoSchema = z.object({
    code: z.string().trim().min(3).max(30),
    description: z.string().trim().min(1).max(200),
    type: z.enum(["percent", "fixed"]),
    percentBps: z.number().int().optional().nullable(),
    amountFils: z.number().int().optional().nullable(),
    serviceId: z.string().uuid().nullable().optional(),
    firstBookingOnly: z.boolean().optional(),
    perCustomerLimit: z.number().int().min(1).optional(),
    totalLimit: z.number().int().min(1).nullable().optional(),
    validFrom: z.coerce.date().nullable().optional(),
    validTo: z.coerce.date().nullable().optional(),
    active: z.boolean().optional(),
  });
  r.post("/v1/admin/promotions", pricing, async (req, res) => res.status(201).json(await savePromotion(ctx, admin(req), promoSchema.parse(req.body))));
  r.put("/v1/admin/promotions/:id", pricing, async (req, res) => res.json(await savePromotion(ctx, admin(req), promoSchema.parse(req.body), req.params.id)));
  // ── Affiliates ──
  r.get("/v1/admin/affiliates", async (_req, res) => res.json(await listAffiliates(ctx)));
  r.get("/v1/admin/affiliates/:id", async (req, res) => res.json(await affiliateDetail(ctx, req.params.id)));
  const affiliateSchema = z.object({
    name: z.string().trim().min(1).max(80),
    phone: z.string().max(30).nullable().optional(),
    email: z.union([z.literal(""), z.string().trim().email()]).nullable().optional(),
    notes: z.string().max(1000).nullable().optional(),
    code: z.string().trim().min(3).max(30),
    discountType: z.enum(["percent", "fixed"]),
    discountBps: z.number().int().nullable().optional(),
    discountFils: z.number().int().nullable().optional(),
    newCustomersOnly: z.boolean(),
    commissionType: z.enum(["percent", "fixed"]),
    commissionBps: z.number().int().nullable().optional(),
    commissionFils: z.number().int().nullable().optional(),
    everyBooking: z.boolean(),
    active: z.boolean(),
  });
  r.post("/v1/admin/affiliates", pricing, async (req, res) => res.status(201).json(await saveAffiliate(ctx, admin(req), affiliateSchema.parse(req.body))));
  r.put("/v1/admin/affiliates/:id", pricing, async (req, res) => res.json(await saveAffiliate(ctx, admin(req), affiliateSchema.parse(req.body), req.params.id)));
  const affiliatePayoutSchema = z.object({ amountFils: z.number().int().min(1), method: z.enum(["zelle", "bank_transfer", "cash", "other"]), reference: z.string().max(100).nullable().optional() });
  r.post("/v1/admin/affiliates/:id/payouts", requirePermission("payouts.record"), async (req, res) =>
    res.status(201).json(await recordAffiliatePayout(ctx, admin(req), String(req.params.id), affiliatePayoutSchema.parse(req.body))),
  );

  const audienceSchema = z.object({ role: z.enum(["customer", "partner"]), zoneIds: z.array(z.string().uuid()).optional(), inactiveDays: z.number().int().min(1).max(365).optional() });
  r.post("/v1/admin/broadcasts/audience", async (req, res) => res.json({ count: (await audienceUsers(ctx, audienceSchema.parse(req.body))).length }));
  r.get("/v1/admin/broadcasts", async (_req, res) => res.json(await listBroadcasts(ctx)));
  r.post("/v1/admin/broadcasts", pricing, async (req, res) => {
    const input = z.object({ channel: z.enum(["push", "sms"]), audience: audienceSchema, title: z.string().max(60).optional(), messageEn: z.string().trim().min(3).max(500), messageEs: z.string().trim().min(3).max(500), scheduledAt: z.coerce.date().optional() }).parse(req.body);
    res.status(201).json(await scheduleBroadcast(ctx, req.auth!.sub, input));
  });

  // ── Finance ──
  r.get("/v1/admin/finance/summary", async (req, res) => res.json(await financeSummary(ctx, month.parse(req.query.month))));
  r.get("/v1/admin/finance/balances", async (_req, res) => res.json(await partnerBalances(ctx)));
  r.get("/v1/admin/finance/payouts", async (req, res) => res.json(await listPayouts(ctx, month.parse(req.query.month))));
  r.post("/v1/admin/finance/payouts", async (req, res) => {
    const input = z.object({ partnerId: z.string().uuid(), amountFils: z.number().int().positive(), method: z.enum(["bank_transfer", "cash"]), bankReference: z.string().max(100).optional(), proofKey: z.string().optional(), note: z.string().max(300).optional(), settleCashFils: z.number().int().min(0).optional() }).parse(req.body);
    res.status(201).json(await recordPayout(ctx, admin(req), input));
  });
  r.get("/v1/admin/finance/transactions", async (req, res) => {
    const q = z.object({ month, kind: z.enum(["charge", "refund"]).optional() }).parse(req.query);
    res.json(await listTransactions(ctx, q.month, q.kind));
  });
  r.get("/v1/admin/finance/export.csv", async (req, res) => {
    const rows = await listTransactions(ctx, month.parse(req.query.month));
    res.type("text/csv").attachment("transactions.csv").send(
      toCsv(rows.map(({ p, ref, customer }) => ({ date: p.createdAt, booking: ref, customer, kind: p.kind, method: p.method, state: p.state, amountUsd: (p.amountFils / 100).toFixed(2), reference: p.manualReference ?? p.providerRef, reason: p.reason }))),
    );
  });

  // ── Support ──
  r.get("/v1/admin/issues", async (req, res) => {
    const q = z.object({ status: z.string().optional(), disputes: z.enum(["true", "false"]).optional(), mine: z.enum(["true", "false"]).optional() }).parse(req.query);
    res.json(await listIssues(ctx, { status: q.status, disputes: q.disputes === "true" ? true : undefined, mine: q.mine === "true" ? req.auth!.sub : undefined }));
  });
  r.get("/v1/admin/issues/:id", async (req, res) => res.json(await issueDetail(ctx, await getIssue(ctx, req.params.id), { id: req.auth!.sub, role: "admin" })));
  r.post("/v1/admin/issues/:id/messages", async (req, res) => {
    const { body } = z.object({ body: z.string().trim().min(1).max(2000) }).parse(req.body);
    res.status(201).json(await postIssueMessage(ctx, await getIssue(ctx, req.params.id), { id: req.auth!.sub, role: "admin" }, body));
  });
  r.post("/v1/admin/issues/:id/offer", async (req, res) => {
    const input = z.object({ options: z.array(z.object({ kind: z.enum(["reclean", "refund", "credit"]), amountFils: z.number().int().min(0), label: z.string().trim().min(2).max(120) })).min(1).max(4), message: z.string().max(1000).optional() }).parse(req.body);
    const a = admin(req);
    const limit = REFUND_LIMIT_FILS[a.adminRole];
    if (limit !== null && input.options.some((o) => o.kind === "refund" && o.amountFils > limit)) throw new AppError(403, "refund_over_limit", `Your role can offer refunds up to $${(limit / 100).toFixed(0)}`);
    res.json(await offerResolutions(ctx, a, await getIssue(ctx, req.params.id), input.options, input.message));
  });
  r.post("/v1/admin/issues/:id/resolve", async (req, res) => {
    const input = z.object({ partnerOutcome: z.enum(["deduct", "none"]).optional(), deductionFils: z.number().int().min(0).optional(), note: z.string().max(1000).optional(), refundFils: z.number().int().min(0).optional(), creditFils: z.number().int().min(0).optional() }).parse(req.body);
    res.json(await resolveIssue(ctx, admin(req), await getIssue(ctx, req.params.id), input));
  });
  r.post("/v1/admin/issues/:id/escalate", async (req, res) => {
    await escalateIssue(ctx, req.auth!.sub, await getIssue(ctx, req.params.id));
    res.status(204).end();
  });
  r.post("/v1/admin/sos/:id/resolve", async (req, res) => {
    const { note } = z.object({ note: z.string().max(500).optional() }).parse(req.body ?? {});
    res.json(await closeSos(ctx, req.params.id, { id: req.auth!.sub, role: "admin" }, note));
  });

  // ── Staff and audit ──
  const staffOnly = requirePermission("admins.manage");
  r.get("/v1/admin/staff", async (_req, res) => res.json(await listStaff(ctx)));
  r.post("/v1/admin/staff", staffOnly, async (req, res) => {
    const input = z.object({ email: z.string().trim().toLowerCase().email(), name: z.string().trim().min(1).max(120), adminRole: z.enum(ADMIN_ROLES) }).parse(req.body);
    res.status(201).json(await inviteStaff(ctx, admin(req), input));
  });
  r.patch("/v1/admin/staff/:id", staffOnly, async (req, res) => {
    const input = z.object({ adminRole: z.enum(ADMIN_ROLES).optional(), disabled: z.boolean().optional() }).parse(req.body);
    await updateStaff(ctx, admin(req), req.params.id, input);
    res.status(204).end();
  });
  r.delete("/v1/admin/staff/:id", staffOnly, async (req, res) => {
    await deleteStaff(ctx, admin(req), z.string().uuid().parse(req.params.id));
    res.status(204).end();
  });
  // Any admin, for their own sign-in only.
  r.put("/v1/admin/me/2fa", async (req, res) => {
    const input = z.object({ enabled: z.boolean(), password: z.string().max(200).optional(), code: z.string().max(10).optional() }).parse(req.body);
    await setOwnTwoFactor(ctx, req.auth!.sub, { ...input, ip: req.ip });
    res.status(204).end();
  });
  r.put("/v1/admin/me/password", async (req, res) => {
    const input = z.object({ currentPassword: z.string().max(200), newPassword: createAdminSchema.shape.password }).parse(req.body);
    await changeOwnPassword(ctx, req.auth!.sub, { ...input, ip: req.ip });
    res.status(204).end();
  });
  r.put("/v1/admin/me/email", async (req, res) => {
    const input = z.object({ password: z.string().max(200), email: z.string().trim().toLowerCase().email() }).parse(req.body);
    await changeOwnEmail(ctx, req.auth!.sub, { ...input, ip: req.ip });
    res.status(204).end();
  });
  r.get("/v1/admin/audit", async (_req, res) => res.json(await listAudit(ctx)));

  const manage = requirePermission("admins.manage");
  r.get("/v1/admin/integrations/google", manage, async (_req, res) => res.json(await googleMailStatus(ctx)));
  r.get("/v1/admin/integrations/google/connect-url", manage, async (req, res) => res.json({ url: await googleConnectUrl(ctx, req.auth!.sub) }));
  r.delete("/v1/admin/integrations/google", manage, async (req, res) => {
    await googleMailDisconnect(ctx, req.auth!.sub);
    res.status(204).end();
  });

  return r;
}

