import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { normalizePhone } from "@petals/shared";
import type { AppContext } from "../../context";
import {
  addresses,
  bookings,
  businessAccounts,
  businessInvites,
  businessMembers,
  businessSites,
  contracts,
  extraCharges,
  invoices,
  payments,
  services,
  users,
} from "../../db/schema";
import { AppError } from "../../lib/errors";
import { nextContractRef, nextInvoiceRef } from "../../lib/refs";
import { addDays, dowOf, dubaiParts, fromDubai } from "../../lib/time";
import { audit } from "../auth/admin.service";
import { createBooking, findOrCreateCustomer } from "../bookings/booking.service";
import { saveAddress, type AddressInput } from "../customers/customer.service";
import { monthRange } from "../money/finance.service";
import { startCheckout } from "../money/payment.service";

export type BusinessRole = "owner" | "site_manager" | "billing";

export async function membership(ctx: AppContext, businessId: string, userId: string) {
  const m = await ctx.db.query.businessMembers.findFirst({ where: and(eq(businessMembers.businessId, businessId), eq(businessMembers.userId, userId)) });
  if (!m) throw new AppError(403, "forbidden", "You're not part of this business");
  return m;
}

// ── Admin: accounts, sites, contracts ────────────────────────────────────────

export async function createBusiness(
  ctx: AppContext,
  adminId: string,
  input: { name: string; trn?: string; billingEmail?: string; creditLimitFils?: number; paymentTermsDays?: number; owner: { phone: string; name: string } },
) {
  const [biz] = await ctx.db
    .insert(businessAccounts)
    .values({ name: input.name, trn: input.trn, billingEmail: input.billingEmail, creditLimitFils: input.creditLimitFils ?? 0, paymentTermsDays: input.paymentTermsDays ?? 15, accountManagerId: adminId })
    .returning();
  const owner = await findOrCreateCustomer(ctx, input.owner.phone, input.owner.name);
  await ctx.db.insert(businessMembers).values({ businessId: biz!.id, userId: owner.id, role: "owner" }).onConflictDoNothing();
  await audit(ctx, { actorId: adminId, actorRole: "admin", action: "business.created", entity: "business", entityId: biz!.id, meta: { name: input.name } });
  return biz!;
}

export async function updateBusiness(ctx: AppContext, id: string, input: Partial<{ name: string; trn: string; billingEmail: string; creditLimitFils: number; paymentTermsDays: number; notes: string }>) {
  const [row] = await ctx.db.update(businessAccounts).set(input).where(eq(businessAccounts.id, id)).returning();
  if (!row) throw new AppError(404, "not_found", "Business not found");
  return row;
}

export async function addSite(ctx: AppContext, businessId: string, input: { name: string; address: AddressInput; areaM2?: number; contactName?: string; contactPhone?: string }) {
  const address = await saveAddress(ctx, { businessId }, { ...input.address, label: input.name, propertyType: input.address.propertyType ?? "office" });
  const [site] = await ctx.db
    .insert(businessSites)
    .values({ businessId, name: input.name, addressId: address.id, areaM2: input.areaM2, contactName: input.contactName, contactPhone: input.contactPhone ? normalizePhone(input.contactPhone) : null })
    .returning();
  return site!;
}

export async function createContract(
  ctx: AppContext,
  adminId: string,
  input: { businessId: string; siteId: string; serviceId: string; description: string; schedule: { days: number[]; startTime: string; durationMin: number; cleaners: number; bringSupplies: boolean }; visitPriceFils: number; startsOn: string; endsOn: string },
) {
  const site = await ctx.db.query.businessSites.findFirst({ where: and(eq(businessSites.id, input.siteId), eq(businessSites.businessId, input.businessId)) });
  if (!site) throw new AppError(404, "not_found", "Site not found");
  if (!input.schedule.days.length) throw new AppError(400, "invalid_schedule", "Pick at least one day");
  const [row] = await ctx.db
    .insert(contracts)
    .values({ ...input, ref: await nextContractRef(ctx.db), generatedUntil: addDays(input.startsOn, -1) })
    .returning();
  await audit(ctx, { actorId: adminId, actorRole: "admin", action: "contract.created", entity: "business", entityId: input.businessId, meta: { ref: row!.ref } });
  await generateContractVisits(ctx, row!.id);
  return row!;
}

export async function setContractStatus(ctx: AppContext, id: string, status: "active" | "paused" | "ended") {
  const [row] = await ctx.db.update(contracts).set({ status }).where(eq(contracts.id, id)).returning();
  if (!row) throw new AppError(404, "not_found", "Contract not found");
  return row;
}

/** Creates contract visits two weeks ahead (daily job). Paid by monthly invoice. */
export async function generateContractVisits(ctx: AppContext, contractId?: string) {
  const list = await ctx.db
    .select()
    .from(contracts)
    .where(and(eq(contracts.status, "active"), ...(contractId ? [eq(contracts.id, contractId)] : [])));
  const today = dubaiParts(ctx.now()).date;
  const horizon = addDays(today, 14);
  let created = 0;
  for (const c of list) {
    const owner = await ctx.db.query.businessMembers.findFirst({ where: and(eq(businessMembers.businessId, c.businessId), eq(businessMembers.role, "owner")) });
    const site = await ctx.db.query.businessSites.findFirst({ where: eq(businessSites.id, c.siteId) });
    if (!owner || !site) continue;
    const sched = c.schedule as { days: number[]; startTime: string; durationMin: number; cleaners: number; bringSupplies: boolean };
    let day = addDays(c.generatedUntil ?? addDays(c.startsOn, -1), 1);
    if (day < today) day = today;
    let last = c.generatedUntil;
    while (day <= horizon && day <= c.endsOn) {
      if (day >= c.startsOn && sched.days.includes(dowOf(day))) {
        const startAt = fromDubai(day, sched.startTime);
        if (startAt > ctx.now()) {
          await createBooking(ctx, {
            customerId: owner.userId,
            serviceId: c.serviceId,
            addressId: site.addressId,
            startAt,
            cleaners: sched.cleaners,
            durationMin: sched.durationMin,
            bringSupplies: sched.bringSupplies,
            businessId: c.businessId,
            siteId: c.siteId,
            contractId: c.id,
            fixedSubtotalFils: c.visitPriceFils,
            notes: c.description,
            payment: "invoice",
            createdBy: { role: "system" },
          }).catch((err) => ctx.logger.error({ err, contractId: c.id, day }, "could not create contract visit"));
          created++;
        }
      }
      last = day;
      day = addDays(day, 1);
    }
    if (last) await ctx.db.update(contracts).set({ generatedUntil: last }).where(eq(contracts.id, c.id));
  }
  return created;
}

// ── Members ──────────────────────────────────────────────────────────────────

export async function inviteMember(ctx: AppContext, businessId: string, invitedBy: string, input: { phone: string; role: BusinessRole; siteIds?: string[] }) {
  const phone = normalizePhone(input.phone);
  if (!phone) throw new AppError(400, "invalid_phone", "Invalid phone");
  const existing = await ctx.db.query.users.findFirst({ where: and(eq(users.phone, phone), eq(users.role, "customer")) });
  if (existing) {
    await ctx.db.insert(businessMembers).values({ businessId, userId: existing.id, role: input.role, siteIds: input.siteIds ?? [] }).onConflictDoUpdate({
      target: [businessMembers.businessId, businessMembers.userId],
      set: { role: input.role, siteIds: input.siteIds ?? [] },
    });
    return { added: true };
  }
  await ctx.db.insert(businessInvites).values({ businessId, phone, role: input.role, siteIds: input.siteIds ?? [], invitedBy });
  await ctx.sms.send(phone, "You've been added to a business account on Petals Cleaning. Download the app and sign in with this number.").catch(() => undefined);
  return { invited: true };
}

export async function removeMember(ctx: AppContext, businessId: string, userId: string) {
  const owners = await ctx.db.select().from(businessMembers).where(and(eq(businessMembers.businessId, businessId), eq(businessMembers.role, "owner")));
  if (owners.length === 1 && owners[0]!.userId === userId) throw new AppError(409, "last_owner", "A business needs at least one owner");
  await ctx.db.delete(businessMembers).where(and(eq(businessMembers.businessId, businessId), eq(businessMembers.userId, userId)));
}

// ── Views ────────────────────────────────────────────────────────────────────

export async function businessOverview(ctx: AppContext, businessId: string, viewer?: { userId: string; role: string; siteIds: string[] }) {
  const biz = await ctx.db.query.businessAccounts.findFirst({ where: eq(businessAccounts.id, businessId) });
  if (!biz) throw new AppError(404, "not_found", "Business not found");
  const { from, to } = monthRange(dubaiParts(ctx.now()).date.slice(0, 7));
  let sites = await ctx.db
    .select({ s: businessSites, a: addresses })
    .from(businessSites)
    .innerJoin(addresses, eq(addresses.id, businessSites.addressId))
    .where(eq(businessSites.businessId, businessId))
    .orderBy(asc(businessSites.createdAt));
  if (viewer?.role === "site_manager" && viewer.siteIds.length) sites = sites.filter((s) => viewer.siteIds.includes(s.s.id));

  const monthBookings = await ctx.db
    .select()
    .from(bookings)
    .where(and(eq(bookings.businessId, businessId), gte(bookings.startAt, from), lt(bookings.startAt, to)));
  const done = monthBookings.filter((b) => ["completed", "closed"].includes(b.status));
  const upcoming = await ctx.db
    .select()
    .from(bookings)
    .where(and(eq(bookings.businessId, businessId), gte(bookings.startAt, new Date(ctx.now().getTime() - 6 * 3600_000))))
    .orderBy(asc(bookings.startAt))
    .limit(200);
  const contractRows = await ctx.db
    .select({ c: contracts, serviceEn: services.nameEn, serviceEs: services.nameEs })
    .from(contracts)
    .innerJoin(services, eq(services.id, contracts.serviceId))
    .where(eq(contracts.businessId, businessId))
    .orderBy(desc(contracts.createdAt));
  const members = await ctx.db
    .select({ userId: businessMembers.userId, role: businessMembers.role, siteIds: businessMembers.siteIds, name: users.name, phone: users.phone })
    .from(businessMembers)
    .innerJoin(users, eq(users.id, businessMembers.userId))
    .where(eq(businessMembers.businessId, businessId));
  const invites = await ctx.db.select().from(businessInvites).where(and(eq(businessInvites.businessId, businessId), isNull(businessInvites.acceptedAt)));
  const invoiceRows = viewer?.role === "site_manager" ? [] : await ctx.db.select().from(invoices).where(eq(invoices.businessId, businessId)).orderBy(desc(invoices.periodStart));

  return {
    id: biz.id,
    name: biz.name,
    trn: biz.trn,
    billingEmail: biz.billingEmail,
    creditLimitFils: biz.creditLimitFils,
    paymentTermsDays: biz.paymentTermsDays,
    stats: {
      monthSpendFils: done.reduce((s, b) => s + b.totalFils, 0),
      visits: done.length,
      onTimePct: done.length ? Math.round((done.filter((b) => (b.lateMinutes ?? 0) <= 10).length / done.length) * 100) : 100,
    },
    sites: sites.map(({ s, a }) => {
      const next = upcoming.find((b) => b.siteId === s.id && !["cancelled", "closed", "completed"].includes(b.status));
      return { id: s.id, name: s.name, areaM2: s.areaM2, contactName: s.contactName, contactPhone: s.contactPhone, address: { id: a.id, line1: a.line1, area: a.area, lat: a.lat, lng: a.lng, accessNotes: a.accessNotes }, nextVisit: next ? { bookingId: next.id, ref: next.ref, startAt: next.startAt, status: next.status } : null };
    }),
    contracts: contractRows.map(({ c, serviceEn, serviceEs }) => ({ ...c, serviceEn, serviceEs })),
    members,
    invites: invites.map((i) => ({ phone: i.phone, role: i.role, createdAt: i.createdAt })),
    invoices: invoiceRows,
    upcoming: upcoming.slice(0, 30).map((b) => ({ id: b.id, ref: b.ref, siteId: b.siteId, startAt: b.startAt, status: b.status, totalFils: b.totalFils })),
  };
}

export async function adminBusinessList(ctx: AppContext) {
  const rows = await ctx.db.select().from(businessAccounts).orderBy(asc(businessAccounts.name));
  return Promise.all(
    rows.map(async (b) => {
      const [sites] = await ctx.db.select({ n: sql<string>`count(*)` }).from(businessSites).where(eq(businessSites.businessId, b.id));
      const active = await ctx.db.select().from(contracts).where(and(eq(contracts.businessId, b.id), eq(contracts.status, "active")));
      const [unpaid] = await ctx.db
        .select({ total: sql<string>`coalesce(sum(${invoices.totalFils}), 0)`, due: sql<string | null>`min(${invoices.dueOn})` })
        .from(invoices)
        .where(and(eq(invoices.businessId, b.id), eq(invoices.status, "issued")));
      const visitsPerMonth = (c: (typeof active)[number]) => ((c.schedule as { days: number[] }).days.length * 52) / 12;
      return {
        id: b.id,
        name: b.name,
        sites: Number(sites?.n ?? 0),
        activeContracts: active.length,
        monthlyValueFils: Math.round(active.reduce((s, c) => s + c.visitPriceFils * visitsPerMonth(c), 0)),
        unpaidFils: Number(unpaid?.total ?? 0),
        oldestDue: unpaid?.due ?? null,
        renewal: active.map((c) => c.endsOn).sort()[0] ?? null,
      };
    }),
  );
}

// ── Invoices ─────────────────────────────────────────────────────────────────

/**
 * Bills finished invoice-paid visits from one month, with the extra charges approved on them.
 * An extra approved after its visit was invoiced goes on the next invoice generated.
 * Runs on the 1st; Finance can run it by hand.
 */
export async function generateInvoices(ctx: AppContext, month: string, businessId?: string) {
  const { from, to } = monthRange(month);
  const rows = await ctx.db
    .select({ b: bookings, siteName: businessSites.name })
    .from(bookings)
    .leftJoin(businessSites, eq(businessSites.id, bookings.siteId))
    .where(
      and(
        eq(bookings.paymentMethod, "invoice"),
        isNull(bookings.invoiceId),
        inArray(bookings.status, ["completed", "closed"]),
        gte(bookings.startAt, from),
        lt(bookings.startAt, to),
        sql`${bookings.businessId} is not null`,
        ...(businessId ? [eq(bookings.businessId, businessId)] : []),
      ),
    );
  // Unbilled extras of visits up to this month: on a visit billed now or earlier, or one no longer billed by invoice.
  const extraRows = await ctx.db
    .select({ e: extraCharges, b: bookings, siteName: businessSites.name })
    .from(extraCharges)
    .innerJoin(bookings, eq(bookings.id, extraCharges.bookingId))
    .leftJoin(businessSites, eq(businessSites.id, bookings.siteId))
    .where(
      and(
        eq(extraCharges.onAccount, true),
        eq(extraCharges.status, "paid"),
        isNull(extraCharges.invoiceId),
        lt(bookings.startAt, to),
        or(isNotNull(bookings.invoiceId), and(inArray(bookings.status, ["completed", "closed"]), or(gte(bookings.startAt, from), ne(bookings.paymentMethod, "invoice")))),
        sql`${bookings.businessId} is not null`,
        ...(businessId ? [eq(bookings.businessId, businessId)] : []),
      ),
    )
    .orderBy(asc(bookings.startAt), asc(extraCharges.createdAt));
  const byBusiness = new Map<string, { visits: typeof rows; extras: typeof extraRows }>();
  const group = (id: string) => {
    const g = byBusiness.get(id) ?? { visits: [], extras: [] };
    byBusiness.set(id, g);
    return g;
  };
  for (const r of rows) group(r.b.businessId!).visits.push(r);
  for (const r of extraRows) group(r.b.businessId!).extras.push(r);
  const created = [];
  for (const [bizId, { visits: list, extras }] of byBusiness) {
    const biz = await ctx.db.query.businessAccounts.findFirst({ where: eq(businessAccounts.id, bizId) });
    const bySite = new Map<string, { label: string; bookingIds: string[]; amountFils: number }>();
    for (const { b, siteName } of list) {
      const key = b.siteId ?? "other";
      const line = bySite.get(key) ?? { label: siteName ?? "Other visits", bookingIds: [], amountFils: 0 };
      line.bookingIds.push(b.id);
      line.amountFils += b.subtotalFils;
      bySite.set(key, line);
    }
    const lines = [
      ...[...bySite.values()].map((l) => ({ ...l, label: `${l.label} · ${l.bookingIds.length} visit${l.bookingIds.length === 1 ? "" : "s"}` })),
      ...extras.map(({ e, b, siteName }) => ({ label: `${siteName ?? "Other visits"} · Extra: ${e.description} (${b.ref})`, extraChargeIds: [e.id], amountFils: e.amountFils })),
    ];
    const subtotal = lines.reduce((s, l) => s + l.amountFils, 0);
    const vat = list.reduce((s, r) => s + r.b.vatFils, 0) + extras.reduce((s, r) => s + r.e.vatFils, 0);
    const [inv] = await ctx.db
      .insert(invoices)
      .values({
        ref: await nextInvoiceRef(ctx.db, month, true),
        businessId: bizId,
        periodStart: `${month}-01`,
        periodEnd: dubaiParts(new Date(to.getTime() - 1)).date,
        lines,
        subtotalFils: subtotal,
        vatFils: vat,
        totalFils: subtotal + vat,
        dueOn: addDays(dubaiParts(ctx.now()).date, biz?.paymentTermsDays ?? 15),
      })
      .returning();
    if (list.length) await ctx.db.update(bookings).set({ invoiceId: inv!.id }).where(inArray(bookings.id, list.map((r) => r.b.id)));
    if (extras.length) await ctx.db.update(extraCharges).set({ invoiceId: inv!.id }).where(inArray(extraCharges.id, extras.map((r) => r.e.id)));
    created.push(inv!);
  }
  return created;
}

export async function markInvoicePaid(ctx: AppContext, adminId: string, invoiceId: string, reference: string) {
  const inv = await ctx.db.query.invoices.findFirst({ where: eq(invoices.id, invoiceId) });
  if (!inv) throw new AppError(404, "not_found", "Invoice not found");
  if (inv.status === "paid") return inv;
  await settleInvoice(ctx, inv.id, { method: "bank_transfer", reference, adminId });
  await audit(ctx, { actorId: adminId, actorRole: "admin", action: "invoice.paid", entity: "invoice", entityId: invoiceId, meta: { reference } });
  return ctx.db.query.invoices.findFirst({ where: eq(invoices.id, invoiceId) });
}

async function settleInvoice(ctx: AppContext, invoiceId: string, opts: { method: "bank_transfer" | "card"; reference?: string; adminId?: string }) {
  const inv = (await ctx.db.query.invoices.findFirst({ where: eq(invoices.id, invoiceId) }))!;
  await ctx.db.update(invoices).set({ status: "paid", paidAt: ctx.now() }).where(eq(invoices.id, invoiceId));
  if (opts.method === "bank_transfer") {
    await ctx.db.insert(payments).values({ invoiceId, method: "bank_transfer", provider: "manual", amountFils: inv.totalFils, state: "succeeded", manualReference: opts.reference, recordedById: opts.adminId, createdAt: ctx.now() });
  }
  await ctx.db
    .update(bookings)
    .set({ paymentStatus: "paid", paidFils: sql`${bookings.totalFils}` })
    .where(eq(bookings.invoiceId, invoiceId));
}

/** Business pays an invoice by card: a checkout page for the invoice total. */
export async function payInvoiceByCard(ctx: AppContext, userId: string, invoiceId: string, returnTo?: string) {
  const inv = await ctx.db.query.invoices.findFirst({ where: eq(invoices.id, invoiceId) });
  if (!inv?.businessId) throw new AppError(404, "not_found", "Invoice not found");
  const m = await membership(ctx, inv.businessId, userId);
  if (m.role === "site_manager") throw new AppError(403, "forbidden", "Only owners and billing can pay invoices");
  if (inv.status === "paid") throw new AppError(409, "already_paid", "Already paid");
  let anyBooking = await ctx.db.query.bookings.findFirst({ where: eq(bookings.invoiceId, inv.id) });
  if (!anyBooking) {
    // An invoice can hold only extras of visits billed earlier.
    const extra = await ctx.db.query.extraCharges.findFirst({ where: eq(extraCharges.invoiceId, inv.id) });
    if (extra) anyBooking = await ctx.db.query.bookings.findFirst({ where: eq(bookings.id, extra.bookingId) });
  }
  if (!anyBooking) throw new AppError(409, "empty_invoice", "Nothing to pay");
  const p = await startCheckout(ctx, { kind: "booking", booking: { ...anyBooking, ref: inv.ref } }, { amountFils: inv.totalFils, expiresAt: new Date(ctx.now().getTime() + 3600_000), returnTo });
  await ctx.db.update(payments).set({ invoiceId: inv.id, bookingId: null }).where(eq(payments.id, p.id));
  return p;
}

/**
 * Is there room under the credit limit for another invoiced booking? 0 = no limit.
 * Owed: unpaid invoice bookings, plus extra charges on account that aren't billed yet or are on an unpaid invoice.
 */
export async function withinCredit(ctx: AppContext, businessId: string, newFils: number) {
  const biz = await ctx.db.query.businessAccounts.findFirst({ where: eq(businessAccounts.id, businessId) });
  if (!biz || !biz.creditLimitFils) return true;
  const [owed] = await ctx.db
    .select({ total: sql<string>`coalesce(sum(${bookings.totalFils}), 0)` })
    .from(bookings)
    .where(and(eq(bookings.businessId, businessId), eq(bookings.paymentMethod, "invoice"), eq(bookings.paymentStatus, "unpaid"), sql`${bookings.status} <> 'cancelled'`));
  const [extras] = await ctx.db
    .select({ total: sql<string>`coalesce(sum(${extraCharges.amountFils} + ${extraCharges.vatFils}), 0)` })
    .from(extraCharges)
    .innerJoin(bookings, eq(bookings.id, extraCharges.bookingId))
    .leftJoin(invoices, eq(invoices.id, extraCharges.invoiceId))
    .where(
      and(
        eq(bookings.businessId, businessId),
        eq(extraCharges.onAccount, true),
        eq(extraCharges.status, "paid"),
        // An unbilled extra of a cancelled visit is never invoiced, so it isn't owed.
        or(eq(invoices.status, "issued"), and(isNull(extraCharges.invoiceId), sql`${bookings.status} <> 'cancelled'`)),
      ),
    );
  return Number(owed?.total ?? 0) + Number(extras?.total ?? 0) + newFils <= biz.creditLimitFils;
}
