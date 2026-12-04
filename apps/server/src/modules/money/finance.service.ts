import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { adminCan, type AdminRole } from "@petals/shared";
import type { AppContext } from "../../context";
import { bookings, extraCharges, issues, jobAssignments, ledgerEntries, partnerBankAccounts, partnerProfiles, payments, payouts, users } from "../../db/schema";
import { AppError } from "../../lib/errors";
import { localParts, fromLocal } from "../../lib/time";
import { audit } from "../auth/admin.service";
import { notify } from "../notifications/notify";
import { balance, post } from "./ledger.service";

export function monthRange(month?: string, now = new Date()) {
  const m = month ?? localParts(now).date.slice(0, 7); // "2026-11"
  const [y, mm] = m.split("-").map(Number) as [number, number];
  const next = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
  return { month: m, from: fromLocal(`${m}-01`), to: fromLocal(`${next}-01`) };
}

/** Top of the Finance page (design: gross bookings · tax · commission · payouts due · refunds). */
export async function financeSummary(ctx: AppContext, month?: string) {
  const { from, to, month: m } = monthRange(month, ctx.now());
  const done = and(gte(bookings.startAt, from), lt(bookings.startAt, to), inArray(bookings.status, ["completed", "closed", "disputed"]));
  const [gross] = await ctx.db
    .select({
      total: sql<string>`coalesce(sum(${bookings.totalFils}), 0)`,
      vat: sql<string>`coalesce(sum(${bookings.vatFils}), 0)`,
      subtotal: sql<string>`coalesce(sum(${bookings.subtotalFils}), 0)`,
      partnerPay: sql<string>`coalesce(sum(${bookings.partnerPayFils} * ${bookings.cleaners}), 0)`,
      n: sql<string>`count(*)`,
    })
    .from(bookings)
    .where(done);
  // Approved extra charges that were paid are sales too, with their own tax and partner share.
  const [extra] = await ctx.db
    .select({
      amount: sql<string>`coalesce(sum(${extraCharges.amountFils}), 0)`,
      vat: sql<string>`coalesce(sum(${extraCharges.vatFils}), 0)`,
      partnerShare: sql<string>`coalesce(sum(${extraCharges.partnerShareFils}), 0)`,
    })
    .from(extraCharges)
    .innerJoin(bookings, eq(bookings.id, extraCharges.bookingId))
    .where(and(eq(extraCharges.status, "paid"), done));
  const [refunds] = await ctx.db
    .select({ total: sql<string>`coalesce(sum(${payments.amountFils}), 0)` })
    .from(payments)
    .where(and(eq(payments.kind, "refund"), eq(payments.state, "succeeded"), gte(payments.createdAt, from), lt(payments.createdAt, to)));
  const balances = await partnerBalances(ctx);
  const extraAmount = Number(extra?.amount ?? 0);
  const extraVat = Number(extra?.vat ?? 0);
  const subtotal = Number(gross?.subtotal ?? 0) + extraAmount;
  const partnerPay = Number(gross?.partnerPay ?? 0) + Number(extra?.partnerShare ?? 0);
  return {
    month: m,
    bookings: Number(gross?.n ?? 0),
    grossFils: Number(gross?.total ?? 0) + extraAmount + extraVat,
    vatFils: Number(gross?.vat ?? 0) + extraVat,
    netCommissionFils: subtotal - partnerPay,
    refundsFils: Number(refunds?.total ?? 0),
    payoutsDueFils: balances.reduce((s, b) => s + Math.max(0, b.payableFils), 0),
  };
}

/** What each partner is owed now, and the parts of it (design: Partner payouts table). */
export async function partnerBalances(ctx: AppContext) {
  const rows = await ctx.db
    .select({
      ownerId: ledgerEntries.ownerId,
      account: ledgerEntries.account,
      kind: ledgerEntries.kind,
      total: sql<string>`sum(${ledgerEntries.amountFils})`,
      n: sql<string>`count(*)`,
    })
    .from(ledgerEntries)
    .where(inArray(ledgerEntries.account, ["partner_earnings", "partner_cash"]))
    .groupBy(ledgerEntries.ownerId, ledgerEntries.account, ledgerEntries.kind);
  const ids = [...new Set(rows.map((r) => r.ownerId))];
  if (!ids.length) return [];
  const people = await ctx.db
    .select({ id: users.id, name: users.name, code: partnerProfiles.code })
    .from(users)
    .innerJoin(partnerProfiles, eq(partnerProfiles.userId, users.id))
    .where(inArray(users.id, ids));
  const banks = await ctx.db.select().from(partnerBankAccounts).where(inArray(partnerBankAccounts.partnerId, ids));
  // Pay held for disputed jobs isn't in the ledger yet (credited when the booking closes).
  const held = await ctx.db
    .select({ bookingId: bookings.id, ref: bookings.ref, partnerPayFils: bookings.partnerPayFils, partnerId: jobAssignments.partnerId })
    .from(bookings)
    .innerJoin(jobAssignments, and(eq(jobAssignments.bookingId, bookings.id), eq(jobAssignments.active, true)))
    .where(eq(bookings.status, "disputed"));

  return ids
    .map((id) => {
      const mine = rows.filter((r) => r.ownerId === id);
      const sum = (account: string, kinds?: string[]) =>
        mine.filter((r) => r.account === account && (!kinds || kinds.includes(r.kind))).reduce((s, r) => s + Number(r.total), 0);
      const earnings = sum("partner_earnings");
      const cash = sum("partner_cash");
      const person = people.find((p) => p.id === id);
      const bank = banks.find((b) => b.partnerId === id);
      return {
        partnerId: id,
        name: person?.name ?? null,
        code: person?.code ?? null,
        jobs: Number(mine.find((r) => r.kind === "job_pay")?.n ?? 0),
        jobPayFils: sum("partner_earnings", ["job_pay", "extra_share"]),
        tipsFils: sum("partner_earnings", ["tip"]),
        bonusFils: sum("partner_earnings", ["bonus"]),
        deductionsFils: sum("partner_earnings", ["deduction"]),
        paidOutFils: -sum("partner_earnings", ["payout"]),
        cashHeldFils: cash,
        payableFils: earnings - cash,
        bank: bank ? { holderName: bank.holderName, last4: bank.ibanLast4, bankName: bank.bankName } : null,
        onHold: !bank ? "No bank account" : null,
        heldForDisputes: held.filter((h) => h.partnerId === id).map((h) => ({ ref: h.ref, amountFils: h.partnerPayFils })),
      };
    })
    .filter((r) => r.payableFils !== 0 || r.cashHeldFils !== 0 || r.heldForDisputes.length)
    .sort((a, b) => b.payableFils - a.payableFils);
}

/** Finance paid a partner (bank transfer done outside the system); record it. */
export async function recordPayout(
  ctx: AppContext,
  admin: { id: string; adminRole: AdminRole },
  input: { partnerId: string; amountFils: number; method: "bank_transfer" | "cash"; bankReference?: string; proofKey?: string; note?: string; settleCashFils?: number },
) {
  if (!adminCan(admin.adminRole, "payouts.record")) throw new AppError(403, "forbidden", "Only Finance can record payouts");
  if (input.amountFils <= 0) throw new AppError(400, "invalid_amount", "Amount must be more than zero");
  if (input.method === "bank_transfer" && !input.bankReference) throw new AppError(400, "reference_required", "Add the bank reference");
  const earnings = await balance(ctx, "partner_earnings", input.partnerId);
  const cash = await balance(ctx, "partner_cash", input.partnerId);
  const settle = Math.min(Math.max(0, input.settleCashFils ?? cash), cash);
  if (input.amountFils + settle > earnings) {
    throw new AppError(400, "payout_too_large", `At most $${((earnings - settle) / 100).toFixed(2)} is owed`);
  }
  const [payout] = await ctx.db
    .insert(payouts)
    .values({ partnerId: input.partnerId, amountFils: input.amountFils, method: input.method, bankReference: input.bankReference, proofKey: input.proofKey, note: input.note, paidById: admin.id, paidAt: ctx.now(), createdAt: ctx.now() })
    .returning();
  await post(ctx, { account: "partner_earnings", ownerId: input.partnerId, amountFils: -input.amountFils, kind: "payout", payoutId: payout!.id, note: input.bankReference ?? input.method, createdById: admin.id });
  if (settle > 0) {
    // Cash the partner collected is netted off: it reduces both what they're owed and what they hold.
    await post(ctx, { account: "partner_earnings", ownerId: input.partnerId, amountFils: -settle, kind: "cash_settled", payoutId: payout!.id, note: "Cash collected on jobs", createdById: admin.id });
    await post(ctx, { account: "partner_cash", ownerId: input.partnerId, amountFils: -settle, kind: "cash_settled", payoutId: payout!.id, createdById: admin.id });
  }
  await audit(ctx, { actorId: admin.id, actorRole: admin.adminRole, action: "payout.recorded", entity: "partner", entityId: input.partnerId, meta: { amountFils: input.amountFils, reference: input.bankReference, settleCash: settle } });
  await notify(ctx, input.partnerId, "payout_sent", { amount: { usd: input.amountFils }, reference: input.bankReference ?? input.method });
  return payout!;
}

export async function listPayouts(ctx: AppContext, month?: string) {
  const { from, to } = monthRange(month, ctx.now());
  return ctx.db
    .select({ p: payouts, name: users.name })
    .from(payouts)
    .innerJoin(users, eq(users.id, payouts.partnerId))
    .where(and(gte(payouts.paidAt, from), lt(payouts.paidAt, to)))
    .orderBy(desc(payouts.paidAt));
}

export async function listTransactions(ctx: AppContext, month?: string, kind?: "charge" | "refund") {
  const { from, to } = monthRange(month, ctx.now());
  return ctx.db
    .select({ p: payments, ref: bookings.ref, customer: users.name })
    .from(payments)
    .leftJoin(bookings, eq(bookings.id, payments.bookingId))
    .leftJoin(users, eq(users.id, payments.userId))
    .where(and(gte(payments.createdAt, from), lt(payments.createdAt, to), ...(kind ? [eq(payments.kind, kind)] : [])))
    .orderBy(desc(payments.createdAt))
    .limit(500);
}

/** Disputed bookings whose partner pay is on hold. */
export async function heldPayouts(ctx: AppContext) {
  return ctx.db
    .select({ bookingId: bookings.id, ref: bookings.ref, issueRef: issues.ref })
    .from(bookings)
    .leftJoin(issues, and(eq(issues.bookingId, bookings.id), eq(issues.isDispute, true)))
    .where(eq(bookings.status, "disputed"));
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]!);
  const esc = (v: unknown) => {
    const s = v instanceof Date ? v.toISOString() : v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
}
