import { and, asc, count, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { AppContext } from "../../context";
import {
  addresses,
  bookings,
  businessAccounts,
  businessInvites,
  businessMembers,
  customerFavourites,
  issues,
  jobAssignments,
  partnerProfiles,
  payments,
  referrals,
  ratings,
  staffNotes,
  subscriptions,
  users,
  zones,
} from "../../db/schema";
import { AppError } from "../../lib/errors";
import { nearestZone } from "../../lib/geo";
import { audit } from "../auth/admin.service";
import { shortName } from "../bookings/booking.state";
import { isAffiliateCode } from "../affiliates/affiliate.service";
import { balance, creditWallet, entries } from "../money/ledger.service";

// ── Addresses ────────────────────────────────────────────────────────────────

export interface AddressInput {
  label?: string;
  line1: string;
  area: string;
  city?: string;
  lat: number;
  lng: number;
  propertyType?: string | null;
  bedrooms?: number | null;
  accessNotes?: string | null;
  isDefault?: boolean;
}

export async function listAddresses(ctx: AppContext, owner: { userId?: string; businessId?: string }) {
  return ctx.db
    .select()
    .from(addresses)
    .where(and(owner.businessId ? eq(addresses.businessId, owner.businessId) : eq(addresses.userId, owner.userId!), isNull(addresses.deletedAt)))
    .orderBy(desc(addresses.isDefault), asc(addresses.createdAt));
}

export async function saveAddress(ctx: AppContext, owner: { userId?: string; businessId?: string }, input: AddressInput, id?: string) {
  const zoneList = await ctx.db.select().from(zones);
  const zone = nearestZone(input, zoneList);
  const values = {
    label: input.label ?? "Home",
    line1: input.line1,
    area: input.area || zone?.nameEn || "",
    city: input.city ?? "Los Angeles",
    lat: input.lat,
    lng: input.lng,
    zoneId: zone?.id ?? null,
    propertyType: input.propertyType ?? null,
    bedrooms: input.bedrooms ?? null,
    accessNotes: input.accessNotes ?? null,
  };
  let row;
  if (id) {
    const existing = await ctx.db.query.addresses.findFirst({ where: eq(addresses.id, id) });
    if (!existing || (owner.userId && existing.userId !== owner.userId) || (owner.businessId && existing.businessId !== owner.businessId)) throw new AppError(404, "not_found", "Address not found");
    [row] = await ctx.db.update(addresses).set(values).where(eq(addresses.id, id)).returning();
  } else {
    const isFirst = !(await listAddresses(ctx, owner)).length;
    [row] = await ctx.db
      .insert(addresses)
      .values({ ...values, userId: owner.userId ?? null, businessId: owner.businessId ?? null, isDefault: input.isDefault || isFirst, createdAt: ctx.now() })
      .returning();
  }
  if (input.isDefault && row) {
    await ctx.db
      .update(addresses)
      .set({ isDefault: false })
      .where(and(owner.businessId ? eq(addresses.businessId, owner.businessId) : eq(addresses.userId, owner.userId!), ne(addresses.id, row.id)));
  }
  return { ...row!, inServiceArea: !!zone };
}

export async function deleteAddress(ctx: AppContext, userId: string, id: string) {
  const [row] = await ctx.db.update(addresses).set({ deletedAt: ctx.now(), isDefault: false }).where(and(eq(addresses.id, id), eq(addresses.userId, userId))).returning();
  if (!row) throw new AppError(404, "not_found", "Address not found");
}

// ── Profile, wallet, favourites, referral ────────────────────────────────────

function makeReferralCode(name: string | null) {
  const base = (name?.split(/\s+/)[0] ?? "PETALS").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 8) || "PETALS";
  return `${base}${Math.floor(10 + Math.random() * 90)}`;
}

/** Gives a customer their share code (first time only). */
export async function ensureReferralCode(ctx: AppContext, userId: string) {
  const u = await ctx.db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!u || u.role !== "customer") return null;
  if (u.referralCode) return u.referralCode;
  for (let i = 0; i < 5; i++) {
    const code = makeReferralCode(u.name);
    try {
      await ctx.db.update(users).set({ referralCode: code }).where(eq(users.id, userId));
      return code;
    } catch {
      /* taken — try another */
    }
  }
  return null;
}

/** New customer enters a friend's code (before their first booking). */
export async function applyReferralCode(ctx: AppContext, userId: string, rawCode: string) {
  const code = rawCode.trim().toUpperCase();
  const me = await ctx.db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!me) throw new AppError(404, "not_found", "Account not found");
  if (me.referredById) throw new AppError(409, "referral_already_applied", "You've already used a referral code");
  const [prior] = await ctx.db.select({ n: count() }).from(bookings).where(eq(bookings.customerId, userId));
  if ((prior?.n ?? 0) > 0) throw new AppError(409, "referral_too_late", "Referral codes are for new customers");
  const referrer = await ctx.db.query.users.findFirst({ where: and(eq(users.referralCode, code), eq(users.role, "customer")) });
  if (!referrer && (await isAffiliateCode(ctx, code))) return { inviteCode: code }; // the app keeps it for the booking
  if (!referrer || referrer.id === userId) throw new AppError(400, "referral_invalid", "That code isn't valid");
  await ctx.db.update(users).set({ referredById: referrer.id }).where(eq(users.id, userId));
  await ctx.db.insert(referrals).values({ referrerId: referrer.id, refereeId: userId, createdAt: ctx.now() }).onConflictDoNothing();
  return { referrerName: shortName(referrer.name).replace("Your cleaner", "a friend") };
}

export async function referralSummary(ctx: AppContext, userId: string) {
  const code = await ensureReferralCode(ctx, userId);
  const rows = await ctx.db
    .select({ status: referrals.status, name: users.name, createdAt: referrals.createdAt })
    .from(referrals)
    .innerJoin(users, eq(users.id, referrals.refereeId))
    .where(eq(referrals.referrerId, userId))
    .orderBy(desc(referrals.createdAt));
  return { code, friends: rows.map((r) => ({ name: shortName(r.name).replace("Your cleaner", "Friend"), status: r.status, at: r.createdAt })), rewarded: rows.filter((r) => r.status === "rewarded").length };
}

export async function walletView(ctx: AppContext, userId: string) {
  return { balanceFils: await balance(ctx, "customer_wallet", userId), entries: await entries(ctx, "customer_wallet", userId, { limit: 50 }) };
}

export async function listFavourites(ctx: AppContext, customerId: string) {
  const rows = await ctx.db
    .select({ partnerId: customerFavourites.partnerId, name: users.name, ratingSum: partnerProfiles.ratingSum, ratingCount: partnerProfiles.ratingCount, skills: partnerProfiles.skills })
    .from(customerFavourites)
    .innerJoin(users, eq(users.id, customerFavourites.partnerId))
    .innerJoin(partnerProfiles, eq(partnerProfiles.userId, customerFavourites.partnerId))
    .where(eq(customerFavourites.customerId, customerId));
  const together = rows.length
    ? await ctx.db
        .select({ partnerId: ratings.partnerId, n: count() })
        .from(ratings)
        .where(and(eq(ratings.customerId, customerId), inArray(ratings.partnerId, rows.map((r) => r.partnerId))))
        .groupBy(ratings.partnerId)
    : [];
  return rows.map((r) => ({
    partnerId: r.partnerId,
    name: shortName(r.name),
    rating: r.ratingCount ? Math.round((r.ratingSum / r.ratingCount) * 10) / 10 : null,
    jobsWithYou: together.find((t) => t.partnerId === r.partnerId)?.n ?? 0,
    skills: r.skills,
  }));
}

export async function setFavourite(ctx: AppContext, customerId: string, partnerId: string, on: boolean) {
  if (on) {
    const [hadJob] = await ctx.db
      .select({ id: jobAssignments.id })
      .from(jobAssignments)
      .innerJoin(bookings, eq(bookings.id, jobAssignments.bookingId))
      .where(and(eq(jobAssignments.partnerId, partnerId), eq(bookings.customerId, customerId)))
      .limit(1);
    if (!hadJob) throw new AppError(400, "not_your_cleaner", "You can favourite cleaners who've worked for you");
    await ctx.db.insert(customerFavourites).values({ customerId, partnerId }).onConflictDoNothing();
  } else {
    await ctx.db.delete(customerFavourites).where(and(eq(customerFavourites.customerId, customerId), eq(customerFavourites.partnerId, partnerId)));
  }
}

/** Business accounts this person belongs to; also accepts pending invites for their phone. */
export async function myBusinesses(ctx: AppContext, userId: string) {
  const me = await ctx.db.query.users.findFirst({ where: eq(users.id, userId) });
  if (me?.phone) {
    const invites = await ctx.db.select().from(businessInvites).where(and(eq(businessInvites.phone, me.phone), isNull(businessInvites.acceptedAt)));
    for (const inv of invites) {
      await ctx.db.insert(businessMembers).values({ businessId: inv.businessId, userId, role: inv.role, siteIds: inv.siteIds }).onConflictDoNothing();
      await ctx.db.update(businessInvites).set({ acceptedAt: ctx.now() }).where(eq(businessInvites.id, inv.id));
    }
  }
  return ctx.db
    .select({ id: businessAccounts.id, name: businessAccounts.name, role: businessMembers.role, siteIds: businessMembers.siteIds })
    .from(businessMembers)
    .innerJoin(businessAccounts, eq(businessAccounts.id, businessMembers.businessId))
    .where(eq(businessMembers.userId, userId));
}

// ── Admin ────────────────────────────────────────────────────────────────────

export async function adminCustomerList(ctx: AppContext, search?: string, limit = 100, offset = 0) {
  const q = search?.trim();
  // Drizzle writes `${users.id}` in a selected field as a bare "id", which a subquery reads as its own id.
  const userId = sql`${users}.${sql.identifier("id")}`;
  const rows = await ctx.db
    .select({
      u: users,
      bookings: sql<string>`(select count(*) from bookings b where b.customer_id = ${userId} and b.status <> 'cancelled')`,
      spend: sql<string>`(select coalesce(sum(b.paid_fils - b.refunded_fils), 0) from bookings b where b.customer_id = ${userId})`,
      lastBooking: sql<Date | null>`(select max(b.start_at) from bookings b where b.customer_id = ${userId})`,
      plan: sql<string | null>`(select s.frequency from subscriptions s where s.customer_id = ${userId} and s.status = 'active' limit 1)`,
      area: sql<string | null>`(select a.area from addresses a where a.user_id = ${userId} and a.deleted_at is null order by a.is_default desc limit 1)`,
    })
    .from(users)
    .where(and(eq(users.role, "customer"), ...(q ? [sql`(${users.name} ilike ${"%" + q + "%"} or ${users.phone} ilike ${"%" + q.replace(/\s/g, "") + "%"} or ${users.email} ilike ${"%" + q + "%"})`] : [])))
    .orderBy(desc(users.createdAt))
    .limit(limit)
    .offset(offset);
  const [total] = await ctx.db.select({ n: count() }).from(users).where(eq(users.role, "customer"));
  return {
    total: total?.n ?? 0,
    rows: rows.map((r) => ({
      id: r.u.id,
      name: r.u.name,
      phone: r.u.phone,
      email: r.u.email,
      status: r.u.status,
      area: r.area,
      bookings: Number(r.bookings),
      lifetimeSpendFils: Number(r.spend),
      plan: r.plan,
      lastBookingAt: r.lastBooking,
      createdAt: r.u.createdAt,
    })),
  };
}

export async function adminCustomerDetail(ctx: AppContext, customerId: string) {
  const u = await ctx.db.query.users.findFirst({ where: and(eq(users.id, customerId), eq(users.role, "customer")) });
  if (!u) throw new AppError(404, "not_found", "Customer not found");
  const [addr, wallet, notes, recentPayments, openIssues, subs, given, biz] = await Promise.all([
    listAddresses(ctx, { userId: customerId }),
    walletView(ctx, customerId),
    ctx.db.select({ n: staffNotes, author: users.name }).from(staffNotes).leftJoin(users, eq(users.id, staffNotes.authorId)).where(and(eq(staffNotes.entity, "customer"), eq(staffNotes.entityId, customerId))).orderBy(desc(staffNotes.createdAt)),
    ctx.db.select({ p: payments, ref: bookings.ref }).from(payments).leftJoin(bookings, eq(bookings.id, payments.bookingId)).where(eq(payments.userId, customerId)).orderBy(desc(payments.createdAt)).limit(10),
    ctx.db.select({ n: count() }).from(issues).where(and(eq(issues.customerId, customerId), inArray(issues.status, ["open", "waiting_customer", "escalated"]))),
    ctx.db.select().from(subscriptions).where(eq(subscriptions.customerId, customerId)),
    ctx.db.select({ avg: sql<string>`avg(${ratings.stars})` }).from(ratings).where(eq(ratings.customerId, customerId)),
    myBusinesses(ctx, customerId),
  ]);
  const [bookingCount] = await ctx.db.select({ n: count() }).from(bookings).where(eq(bookings.customerId, customerId));
  const [refs] = await ctx.db.select({ n: count() }).from(referrals).where(eq(referrals.referrerId, customerId));
  return {
    id: u.id,
    name: u.name,
    phone: u.phone,
    email: u.email,
    locale: u.locale,
    status: u.status,
    createdAt: u.createdAt,
    referralCode: u.referralCode,
    bookings: bookingCount?.n ?? 0,
    addresses: addr,
    walletFils: wallet.balanceFils,
    walletEntries: wallet.entries.slice(0, 20),
    avgRatingGiven: given[0]?.avg ? Math.round(Number(given[0].avg) * 10) / 10 : null,
    openIssues: openIssues[0]?.n ?? 0,
    referrals: refs?.n ?? 0,
    subscriptions: subs,
    businesses: biz,
    recentPayments: recentPayments.map(({ p, ref }) => ({ id: p.id, ref, kind: p.kind, method: p.method, amountFils: p.amountFils, state: p.state, createdAt: p.createdAt })),
    notes: notes.map(({ n, author }) => ({ id: n.id, body: n.body, author, createdAt: n.createdAt })),
  };
}

export async function addStaffNote(ctx: AppContext, adminId: string, entity: "customer" | "partner" | "business", entityId: string, body: string) {
  const [row] = await ctx.db.insert(staffNotes).values({ entity, entityId, body, authorId: adminId, createdAt: ctx.now() }).returning();
  return row!;
}

export async function adminWalletCredit(ctx: AppContext, admin: { id: string; adminRole: string }, customerId: string, amountFils: number, reason: string) {
  if (amountFils <= 0 || amountFils > 500_00) throw new AppError(400, "invalid_amount", "Credit between $0.01 and $500");
  await creditWallet(ctx, customerId, amountFils, "wallet_credit", { note: reason, actorId: admin.id });
  await audit(ctx, { actorId: admin.id, actorRole: admin.adminRole, action: "customer.wallet_credit", entity: "customer", entityId: customerId, meta: { amountFils, reason } });
}

