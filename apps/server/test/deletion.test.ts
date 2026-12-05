import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { addresses, partnerBankAccounts, partnerDocuments, users } from "../src/db/schema";
import { creditWallet } from "../src/modules/money/ledger.service";
import { addAddress, approvedPartner, setup, signIn, type T } from "./flows.helpers";

describe("account deletion", () => {
  let t: T;
  beforeEach(async () => {
    t = await setup();
  });
  afterEach(async () => {
    await t.handle.close();
  });

  const blockers = async (auth: Record<string, string>) => (await request(t.app).get("/v1/me/deletion").set(auth).expect(200)).body.blockers;
  const remove = (auth: Record<string, string>) => request(t.app).delete("/v1/me").set(auth).send({ confirm: true });
  const row = async (id: string) => (await t.ctx.db.query.users.findFirst({ where: eq(users.id, id) }))!;

  it("waits while the customer has wallet credit, then removes their details", async () => {
    const c = await signIn(t, "customer");
    await addAddress(t, c.auth);
    await creditWallet(t.ctx, c.id, 500, "goodwill", { silent: true });
    expect(await blockers(c.auth)).toEqual(["wallet_balance"]);
    expect((await remove(c.auth).expect(409)).body.error.code).toBe("deletion_blocked");
    await creditWallet(t.ctx, c.id, -500, "refund", { silent: true });

    await request(t.app).delete("/v1/me").set(c.auth).send({}).expect(400);
    await remove(c.auth).expect(204);
    const gone = await row(c.id);
    expect(gone).toMatchObject({ name: null, phone: null, email: null });
    expect(gone.deletedAt).toBeTruthy();
    const saved = await t.ctx.db.select().from(addresses).where(eq(addresses.userId, c.id));
    expect(saved.length).toBeGreaterThan(0);
    expect(saved.every((a) => a.line1 === "" && a.lat === 0 && a.deletedAt)).toBe(true);
    await remove(c.auth).expect(401);
  });

  it("removes a cleaner's documents and bank details", async () => {
    const p = await approvedPartner(t);
    await remove(p.auth).expect(204);
    expect((await row(p.id)).phone).toBeNull();
    expect(await t.ctx.db.select().from(partnerDocuments).where(eq(partnerDocuments.partnerId, p.id))).toEqual([]);
    expect(await t.ctx.db.select().from(partnerBankAccounts).where(eq(partnerBankAccounts.partnerId, p.id))).toEqual([]);
  });

  it("lets the same phone start a new account", async () => {
    const first = await signIn(t, "customer", "+13105550999");
    await remove(first.auth).expect(204);
    t.setNow(new Date(t.clock.now.getTime() + 5 * 60_000).toISOString());
    const again = await signIn(t, "customer", "+13105550999");
    expect(again.id).not.toBe(first.id);
  });
});
