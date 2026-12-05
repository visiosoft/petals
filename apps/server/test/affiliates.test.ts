import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { affiliateCommissions, bookings, users } from "../src/db/schema";
import { refundBooking } from "../src/modules/money/payment.service";
import { settleBooking } from "../src/modules/money/settlement";
import { addAddress, adminSession, payDev, serviceId, setup, signIn, THU, type T } from "./flows.helpers";

describe("affiliates", () => {
  let t: T;
  let owner: Awaited<ReturnType<typeof adminSession>>;
  beforeEach(async () => {
    t = await setup();
    owner = await adminSession(t);
  });
  afterEach(async () => {
    await t.handle.close();
  });

  const create = async (over: Record<string, unknown> = {}) =>
    (
      await request(t.app)
        .post("/v1/admin/affiliates")
        .set(owner.auth)
        .send({ name: "Ad Agency", code: "ADS10", discountType: "percent", discountBps: 1000, newCustomersOnly: true, commissionType: "percent", commissionBps: 2000, everyBooking: false, active: true, ...over })
        .expect(201)
    ).body;

  const book = async (c: Awaited<ReturnType<typeof signIn>>, promoCode: string | null, time = "10:00") => {
    const addressId = await addAddress(t, c.auth);
    const res = await request(t.app)
      .post("/v1/bookings")
      .set(c.auth)
      .send({ serviceId: await serviceId(t.ctx, "home-cleaning"), addressId, startAt: THU(time).toISOString(), cleaners: 1, durationMin: 180, payment: "card", promoCode })
      .expect(201);
    if (res.body.checkoutUrl) await payDev(t, res.body.checkoutUrl);
    return row(res.body.booking.id as string);
  };
  const row = async (id: string) => (await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, id) }))!;
  const close = async (id: string) => {
    await t.ctx.db.update(bookings).set({ status: "closed", closedAt: t.clock.now }).where(eq(bookings.id, id));
    await settleBooking(t.ctx, id);
  };
  const detail = async (id: string) => (await request(t.app).get(`/v1/admin/affiliates/${id}`).set(owner.auth).expect(200)).body;
  const pay = (id: string, amountFils: number, auth = owner.auth) => request(t.app).post(`/v1/admin/affiliates/${id}/payouts`).set(auth).send({ amountFils, method: "zelle" });

  it("earns when the job closes, shrinks with refunds and tracks what is owed", async () => {
    const a = await create();
    expect(a.link).toMatch(/\/r\/ADS10$/);
    const b = await book(await signIn(t, "customer"), "ads10");
    expect(b.affiliateId).toBe(a.id);
    expect(b.subtotalFils).toBe(121_50); // 135 less 10 %
    expect(await detail(a.id)).toMatchObject({ bookings: 1, completed: 0, owedFils: 0, upcoming: [{ ref: b.ref }] });

    await close(b.id);
    await settleBooking(t.ctx, b.id); // running twice pays once
    expect(await detail(a.id)).toMatchObject({ completed: 1, earnedFils: 24_30, owedFils: 24_30 });

    await refundBooking(t.ctx, b.id, Math.round(b.totalFils / 3), { reason: "test", actor: { id: null, role: "system" } });
    expect((await detail(a.id)).earnedFils).toBe(16_20);

    await pay(a.id, 16_21).expect(400);
    await pay(a.id, 16_20).expect(201);
    expect(await detail(a.id)).toMatchObject({ paidFils: 16_20, owedFils: 0 });

    // Refunded after being paid out: the balance goes below zero.
    const after = await row(b.id);
    await refundBooking(t.ctx, b.id, after.paidFils - after.refundedFils, { reason: "test", actor: { id: null, role: "system" } });
    expect(await detail(a.id)).toMatchObject({ earnedFils: 0, owedFils: -16_20 });
  });

  it("pays once per customer, or on every booking when set to", async () => {
    const once = await create();
    const c = await signIn(t, "customer");
    const first = await book(c, "ADS10");
    await close(first.id);
    expect((await book(c, null, "15:00")).affiliateId).toBeNull();

    const always = await create({ name: "Building manager", code: "TOWER", discountBps: 0, commissionType: "fixed", commissionFils: 5_00, everyBooking: true });
    const d = await signIn(t, "customer");
    const one = await book(d, "TOWER");
    const two = await book(d, null, "15:00"); // no code needed the second time
    expect(two.affiliateId).toBe(always.id);
    await close(one.id);
    await close(two.id);
    expect(await detail(always.id)).toMatchObject({ completed: 2, earnedFils: 10_00 });
    expect((await detail(once.id)).completed).toBe(1);
    expect(await t.ctx.db.select().from(affiliateCommissions)).toHaveLength(3);
  });

  it("keeps the friend referral discount when the code gives none, and never pays for own bookings", async () => {
    const c = await signIn(t, "customer");
    const friend = await signIn(t, "customer");
    await t.ctx.db.update(users).set({ referredById: friend.id }).where(eq(users.id, c.id));
    const a = await create({ code: "TRACK", discountBps: 0, phone: friend.phone });
    const quote = await request(t.app)
      .post("/v1/quote")
      .set(c.auth)
      .send({ serviceId: await serviceId(t.ctx, "home-cleaning"), durationMin: 180, promoCode: "TRACK" })
      .expect(200);
    expect(quote.body.lines.map((l: { label: string }) => l.label)).toContain("Friend referral");
    const b = await book(c, "TRACK");
    expect(b).toMatchObject({ affiliateId: a.id, totalFils: quote.body.totalFils });

    expect((await book(friend, "TRACK", "15:00")).affiliateId).toBeNull();
  });

  it("keeps affiliate codes apart from coupons and limits who can change or pay them", async () => {
    const a = await create();
    const coupons = await request(t.app).get("/v1/admin/promotions").set(owner.auth).expect(200);
    expect(coupons.body.map((p: { code: string }) => p.code)).not.toContain("ADS10");
    await request(t.app)
      .post("/v1/admin/promotions")
      .set(owner.auth)
      .send({ code: "ADS10", description: "x", type: "percent", percentBps: 500 })
      .expect(409);
    const edited = await request(t.app)
      .put(`/v1/admin/affiliates/${a.id}`)
      .set(owner.auth)
      .send({ name: "Ad Agency", code: "ADS15", discountType: "percent", discountBps: 1500, newCustomersOnly: true, commissionType: "percent", commissionBps: 2000, everyBooking: false, active: true })
      .expect(200);
    expect(edited.body).toMatchObject({ code: "ADS15", discountBps: 1500 });

    const ops = await adminSession(t, "ops");
    await request(t.app).post("/v1/admin/affiliates").set(ops.auth).send({}).expect(403);
    await pay(a.id, 100, ops.auth).expect(403);
    await request(t.app).get("/v1/admin/affiliates").expect(401);
  });

  it("accepts an affiliate code in the sign-up referral box", async () => {
    await create();
    const c = await signIn(t, "customer");
    const res = await request(t.app).post("/v1/me/referral").set(c.auth).send({ code: "ads10" }).expect(200);
    expect(res.body).toEqual({ inviteCode: "ADS10" });
    await request(t.app).post("/v1/me/referral").set(c.auth).send({ code: "NOPE99" }).expect(400);
  });

  it("serves the invite link and counts visits while the code is live", async () => {
    const a = await create();
    const page = await request(t.app).get("/r/ads10").expect(200);
    expect(page.text).toContain("ADS10");
    expect(page.text).toContain("10% off your first booking");
    expect(page.text).toContain("petals://?invite=ADS10");
    expect((await detail(a.id)).linkVisits).toBe(1);

    await request(t.app)
      .put(`/v1/admin/affiliates/${a.id}`)
      .set(owner.auth)
      .send({ name: "Ad Agency", code: "ADS10", discountType: "percent", discountBps: 1000, newCustomersOnly: true, commissionType: "percent", commissionBps: 2000, everyBooking: false, active: false })
      .expect(200);
    await request(t.app).get("/r/ADS10").expect(404);
    await request(t.app).get("/r/<script>").expect(404);
  });
});
