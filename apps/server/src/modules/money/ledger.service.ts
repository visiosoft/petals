import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import type { AppContext } from "../../context";
import { ledgerEntries } from "../../db/schema";
import { notify } from "../notifications/notify";

export type LedgerAccount = "customer_wallet" | "partner_earnings" | "partner_cash";

export async function balance(ctx: AppContext, account: LedgerAccount, ownerId: string): Promise<number> {
  const [row] = await ctx.db
    .select({ total: sql<string>`coalesce(sum(${ledgerEntries.amountFils}), 0)` })
    .from(ledgerEntries)
    .where(and(eq(ledgerEntries.account, account), eq(ledgerEntries.ownerId, ownerId)));
  return Number(row?.total ?? 0);
}

export async function post(
  ctx: AppContext,
  entry: { account: LedgerAccount; ownerId: string; amountFils: number; kind: string; bookingId?: string | null; payoutId?: string | null; note?: string | null; createdById?: string | null; expiresAt?: Date | null },
) {
  if (entry.amountFils === 0) return null;
  const [row] = await ctx.db.insert(ledgerEntries).values({ ...entry, createdAt: ctx.now() }).returning();
  return row!;
}

export async function entries(ctx: AppContext, account: LedgerAccount, ownerId: string, opts: { from?: Date; to?: Date; limit?: number } = {}) {
  return ctx.db
    .select()
    .from(ledgerEntries)
    .where(
      and(
        eq(ledgerEntries.account, account),
        eq(ledgerEntries.ownerId, ownerId),
        ...(opts.from ? [gte(ledgerEntries.createdAt, opts.from)] : []),
        ...(opts.to ? [lt(ledgerEntries.createdAt, opts.to)] : []),
      ),
    )
    .orderBy(desc(ledgerEntries.createdAt))
    .limit(opts.limit ?? 200);
}

/** Adds wallet credit for a customer and tells them. */
export async function creditWallet(ctx: AppContext, customerId: string, amountFils: number, kind: string, opts: { note?: string; bookingId?: string; actorId?: string; silent?: boolean } = {}) {
  const row = await post(ctx, { account: "customer_wallet", ownerId: customerId, amountFils, kind, note: opts.note, bookingId: opts.bookingId, createdById: opts.actorId });
  if (!opts.silent) await notify(ctx, customerId, "wallet_credit", { amount: { aed: amountFils }, note: opts.note ?? "" });
  return row;
}
