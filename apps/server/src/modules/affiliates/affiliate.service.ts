/**
 * Affiliates: someone outside the app (an advertiser, an influencer, a building manager) gets a code
 * and a link. Bookings made with the code are tied to them, and they earn a commission when the job
 * closes. Payouts happen outside the app; the owner records them here.
 */
import { and, count, desc, eq, gt, ne, notInArray, sql, sum } from "drizzle-orm";
import { normalizePhone, percentOf, type AdminRole } from "@petals/shared";
import type { AppContext } from "../../context";
import { affiliateCommissions, affiliatePayouts, affiliates, bookings, promotions, users, type User } from "../../db/schema";
import { AppError } from "../../lib/errors";
import { audit } from "../auth/admin.service";

type Admin = { id: string; adminRole: AdminRole };
type Affiliate = typeof affiliates.$inferSelect;
type Booking = typeof bookings.$inferSelect;

export const AFFILIATE_CODE = /^[A-Z0-9_-]{3,30}$/;

export interface AffiliateInput {
  name: string;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
  code: string;
  /** What the customer gets for using the code. Zero is allowed: the code then only tracks. */
  discountType: "percent" | "fixed";
  discountBps?: number | null;
  discountFils?: number | null;
  newCustomersOnly: boolean;
  /** What the affiliate earns per booking. */
  commissionType: "percent" | "fixed";
  commissionBps?: number | null;
  commissionFils?: number | null;
  everyBooking: boolean;
  active: boolean;
}

export const inviteLink = (ctx: AppContext, code: string) => `${ctx.config.publicUrl}/r/${code}`;

// ── Bookings and money ───────────────────────────────────────────────────────

async function hasEarned(ctx: AppContext, affiliateId: string, customerId: string) {
  const row = await ctx.db.query.affiliateCommissions.findFirst({
    where: and(eq(affiliateCommissions.affiliateId, affiliateId), eq(affiliateCommissions.customerId, customerId), gt(affiliateCommissions.amountFils, 0)),
  });
  return !!row;
}

/**
 * Which affiliate (if any) a new booking belongs to: the owner of the code used, otherwise whoever
 * brought this customer in before, for as long as they can still earn from them.
 */
export async function affiliateForBooking(ctx: AppContext, customer: User, promotionId: string | null): Promise<string | null> {
  const promo = promotionId ? await ctx.db.query.promotions.findFirst({ where: eq(promotions.id, promotionId) }) : null;
  let affiliateId = promo?.affiliateId ?? null;
  if (!affiliateId) {
    const [last] = await ctx.db
      .select({ affiliateId: bookings.affiliateId })
      .from(bookings)
      .where(and(eq(bookings.customerId, customer.id), sql`${bookings.affiliateId} is not null`))
      .orderBy(desc(bookings.createdAt))
      .limit(1);
    affiliateId = last?.affiliateId ?? null;
  }
  if (!affiliateId) return null;
  const a = await ctx.db.query.affiliates.findFirst({ where: eq(affiliates.id, affiliateId) });
  if (!a?.active) return null;
  // Nobody earns from their own bookings.
  if (a.phone && customer.phone && a.phone === customer.phone) return null;
  if (!a.everyBooking && (await hasEarned(ctx, a.id, customer.id))) return null;
  return a.id;
}

/** Pre-tax amount of a booking that the customer has not had back. */
function commissionBase(b: Booking) {
  const kept = Math.max(0, b.totalFils - b.refundedFils);
  return b.totalFils > 0 ? Math.round((b.subtotalFils * kept) / b.totalFils) : 0;
}

/** Called when a booking closes. Safe to run twice. */
export async function recordCommission(ctx: AppContext, bookingId: string) {
  const b = await ctx.db.query.bookings.findFirst({ where: eq(bookings.id, bookingId) });
  if (!b || b.status !== "closed" || !b.affiliateId) return;
  const a = await ctx.db.query.affiliates.findFirst({ where: eq(affiliates.id, b.affiliateId) });
  if (!a || (!a.everyBooking && (await hasEarned(ctx, a.id, b.customerId)))) return;
  const baseFils = commissionBase(b);
  const amountFils = a.commissionType === "percent" ? percentOf(baseFils, a.commissionBps ?? 0) : Math.min(a.commissionFils ?? 0, baseFils);
  if (amountFils <= 0) return;
  await ctx.db
    .insert(affiliateCommissions)
    .values({ affiliateId: a.id, bookingId: b.id, customerId: b.customerId, baseFils, amountFils, createdAt: ctx.now() })
    .onConflictDoNothing();
}

/**
 * A refund after the job closed takes back the same share of the commission. If it was already paid
 * out, the affiliate's balance goes negative and the next commissions make it up.
 */
export async function reduceCommissionAfterRefund(ctx: AppContext, bookingId: string) {
  const row = await ctx.db.query.affiliateCommissions.findFirst({ where: eq(affiliateCommissions.bookingId, bookingId) });
  if (!row || row.baseFils <= 0) return;
  const b = await ctx.db.query.bookings.findFirst({ where: eq(bookings.id, bookingId) });
  if (!b) return;
  const baseFils = commissionBase(b);
  if (baseFils >= row.baseFils) return;
  const amountFils = Math.round((row.amountFils * baseFils) / row.baseFils);
  await ctx.db.update(affiliateCommissions).set({ baseFils, amountFils }).where(eq(affiliateCommissions.id, row.id));
}

// ── Admin ────────────────────────────────────────────────────────────────────

async function totals(ctx: AppContext) {
  const [booked, earned, paid] = await Promise.all([
    ctx.db
      .select({ id: bookings.affiliateId, n: count() })
      .from(bookings)
      .where(ne(bookings.status, "cancelled"))
      .groupBy(bookings.affiliateId),
    ctx.db
      .select({ id: affiliateCommissions.affiliateId, total: sum(affiliateCommissions.amountFils), n: count() })
      .from(affiliateCommissions)
      .where(gt(affiliateCommissions.amountFils, 0))
      .groupBy(affiliateCommissions.affiliateId),
    ctx.db.select({ id: affiliatePayouts.affiliateId, total: sum(affiliatePayouts.amountFils) }).from(affiliatePayouts).groupBy(affiliatePayouts.affiliateId),
  ]);
  return (id: string) => {
    const e = earned.find((r) => r.id === id);
    const earnedFils = Number(e?.total ?? 0);
    const paidFils = Number(paid.find((r) => r.id === id)?.total ?? 0);
    return {
      bookings: booked.find((r) => r.id === id)?.n ?? 0,
      completed: e?.n ?? 0,
      earnedFils,
      paidFils,
      owedFils: earnedFils - paidFils,
    };
  };
}

function toRow(ctx: AppContext, a: Affiliate, p: typeof promotions.$inferSelect, t: Awaited<ReturnType<typeof totals>>) {
  return {
    ...a,
    code: p.code,
    link: inviteLink(ctx, p.code),
    discountType: p.type as "percent" | "fixed",
    discountBps: p.percentBps,
    discountFils: p.amountFils,
    newCustomersOnly: p.firstBookingOnly,
    ...t(a.id),
  };
}

export async function listAffiliates(ctx: AppContext) {
  const [rows, t] = await Promise.all([
    ctx.db.select({ a: affiliates, p: promotions }).from(affiliates).innerJoin(promotions, eq(promotions.affiliateId, affiliates.id)).orderBy(desc(affiliates.createdAt)),
    totals(ctx),
  ]);
  return rows.map(({ a, p }) => toRow(ctx, a, p, t));
}

export async function affiliateDetail(ctx: AppContext, id: string) {
  const [found] = await ctx.db.select({ a: affiliates, p: promotions }).from(affiliates).innerJoin(promotions, eq(promotions.affiliateId, affiliates.id)).where(eq(affiliates.id, id));
  if (!found) throw new AppError(404, "not_found", "Affiliate not found");
  const [t, commissions, upcoming, payouts] = await Promise.all([
    totals(ctx),
    ctx.db
      .select({ id: affiliateCommissions.id, bookingId: bookings.id, ref: bookings.ref, customer: users.name, baseFils: affiliateCommissions.baseFils, amountFils: affiliateCommissions.amountFils, createdAt: affiliateCommissions.createdAt })
      .from(affiliateCommissions)
      .innerJoin(bookings, eq(bookings.id, affiliateCommissions.bookingId))
      .leftJoin(users, eq(users.id, affiliateCommissions.customerId))
      .where(eq(affiliateCommissions.affiliateId, id))
      .orderBy(desc(affiliateCommissions.createdAt))
      .limit(200),
    ctx.db
      .select({ bookingId: bookings.id, ref: bookings.ref, customer: users.name, status: bookings.status, startAt: bookings.startAt, subtotalFils: bookings.subtotalFils })
      .from(bookings)
      .leftJoin(users, eq(users.id, bookings.customerId))
      .where(and(eq(bookings.affiliateId, id), notInArray(bookings.status, ["closed", "cancelled"])))
      .orderBy(bookings.startAt)
      .limit(100),
    ctx.db.select().from(affiliatePayouts).where(eq(affiliatePayouts.affiliateId, id)).orderBy(desc(affiliatePayouts.createdAt)),
  ]);
  return { ...toRow(ctx, found.a, found.p, t), commissions, upcoming, payouts };
}

export async function saveAffiliate(ctx: AppContext, admin: Admin, input: AffiliateInput, id?: string) {
  const code = input.code.trim().toUpperCase();
  if (!AFFILIATE_CODE.test(code)) throw new AppError(400, "invalid_code", "Use 3–30 letters, numbers, - or _");
  const discount = input.discountType === "percent" ? (input.discountBps ?? 0) : (input.discountFils ?? 0);
  if (discount < 0 || (input.discountType === "percent" && discount > 10_000)) throw new AppError(400, "invalid_percent", "Percent must be 0–100");
  const commission = input.commissionType === "percent" ? (input.commissionBps ?? 0) : (input.commissionFils ?? 0);
  if (commission <= 0 || (input.commissionType === "percent" && commission > 10_000)) throw new AppError(400, "invalid_commission", "Enter the commission");
  let phone: string | null = null;
  if (input.phone?.trim()) {
    phone = normalizePhone(input.phone);
    if (!phone) throw new AppError(400, "invalid_phone", "Enter a valid phone number");
  }

  const clash = await ctx.db.query.promotions.findFirst({ where: eq(promotions.code, code) });
  if (clash && (!id || clash.affiliateId !== id)) throw new AppError(409, "code_taken", "That code already exists");

  const person = {
    name: input.name.trim(),
    phone,
    email: input.email?.trim() || null,
    notes: input.notes?.trim() || null,
    commissionType: input.commissionType,
    commissionBps: input.commissionType === "percent" ? commission : null,
    commissionFils: input.commissionType === "fixed" ? commission : null,
    everyBooking: input.everyBooking,
    active: input.active,
  };
  const coupon = {
    code,
    description: `Affiliate: ${person.name}`,
    type: input.discountType,
    percentBps: input.discountType === "percent" ? discount : null,
    amountFils: input.discountType === "fixed" ? discount : null,
    firstBookingOnly: input.newCustomersOnly,
    perCustomerLimit: 1,
    active: input.active,
  };

  const savedId = await ctx.db.transaction(async (tx) => {
    if (id) {
      const [row] = await tx.update(affiliates).set(person).where(eq(affiliates.id, id)).returning({ id: affiliates.id });
      if (!row) throw new AppError(404, "not_found", "Affiliate not found");
      await tx.update(promotions).set(coupon).where(eq(promotions.affiliateId, id));
      return id;
    }
    const [row] = await tx.insert(affiliates).values({ ...person, createdAt: ctx.now() }).returning({ id: affiliates.id });
    await tx.insert(promotions).values({ ...coupon, affiliateId: row!.id });
    return row!.id;
  });
  await audit(ctx, { actorId: admin.id, action: id ? "affiliate.updated" : "affiliate.created", entity: "affiliate", entityId: savedId, meta: { ...person, code } });
  return affiliateDetail(ctx, savedId);
}

/** Writes down a payment made outside the app. Never more than what is owed. */
export async function recordAffiliatePayout(ctx: AppContext, admin: Admin, id: string, input: { amountFils: number; method: string; reference?: string | null }) {
  await ctx.db.transaction(async (tx) => {
    // Locking the affiliate stops two people recording the same money at once.
    const [a] = await tx.select({ id: affiliates.id }).from(affiliates).where(eq(affiliates.id, id)).for("update");
    if (!a) throw new AppError(404, "not_found", "Affiliate not found");
    const [e] = await tx.select({ total: sum(affiliateCommissions.amountFils) }).from(affiliateCommissions).where(eq(affiliateCommissions.affiliateId, id));
    const [p] = await tx.select({ total: sum(affiliatePayouts.amountFils) }).from(affiliatePayouts).where(eq(affiliatePayouts.affiliateId, id));
    const owed = Number(e?.total ?? 0) - Number(p?.total ?? 0);
    if (input.amountFils > owed) throw new AppError(400, "payout_too_large", `Only $${(Math.max(0, owed) / 100).toFixed(2)} is owed`);
    await tx.insert(affiliatePayouts).values({ affiliateId: id, amountFils: input.amountFils, method: input.method, reference: input.reference?.trim() || null, recordedById: admin.id, createdAt: ctx.now() });
  });
  await audit(ctx, { actorId: admin.id, action: "affiliate.payout_recorded", entity: "affiliate", entityId: id, meta: input });
  return affiliateDetail(ctx, id);
}

// ── Invite link ──────────────────────────────────────────────────────────────

async function liveCode(ctx: AppContext, rawCode: string) {
  const code = rawCode.trim().toUpperCase();
  if (!AFFILIATE_CODE.test(code)) return null;
  const [found] = await ctx.db.select({ a: affiliates, p: promotions }).from(promotions).innerJoin(affiliates, eq(affiliates.id, promotions.affiliateId)).where(eq(promotions.code, code));
  return found && found.a.active && found.p.active ? found : null;
}

export const isAffiliateCode = async (ctx: AppContext, code: string) => !!(await liveCode(ctx, code));

/** The live code behind an invite link, counting the visit. Null if it no longer works. */
export async function visitInvite(ctx: AppContext, rawCode: string) {
  const found = await liveCode(ctx, rawCode);
  if (!found) return null;
  await ctx.db
    .update(affiliates)
    .set({ linkVisits: sql`${affiliates.linkVisits} + 1`, updatedAt: found.a.updatedAt })
    .where(eq(affiliates.id, found.a.id));
  return found.p;
}
