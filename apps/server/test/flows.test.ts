import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { and, eq } from "drizzle-orm";
import { bookings, businessAccounts, extraCharges, jobOffers, ledgerEntries, partnerProfiles } from "../src/db/schema";
import { runDueJobs } from "../src/lib/queue";
import { balance } from "../src/modules/money/ledger.service";
import { withinCredit } from "../src/modules/business/business.service";
import { paymentFailed } from "../src/modules/money/payment.service";
import { transition } from "../src/modules/bookings/booking.state";
import { addMinutes, fromLocal } from "../src/lib/time";
import { cleanersOnDuty, liveAlerts } from "../src/modules/reports/reports.service";
import type { RecordingBus } from "../src/lib/bus";
import { addAddress, adminSession, approvedPartner, SANTA_MONICA, payDev, serviceId, setup, signIn, THU, uploadPhoto, type T } from "./flows.helpers";

let t: T;
beforeEach(async () => {
  t = await setup();
});
afterEach(async () => {
  await t.handle.close();
});

async function runJobs() {
  let n = 0;
  while ((await runDueJobs(t.ctx)) > 0 && n < 20) n++;
}

async function bookPaid(customer: Awaited<ReturnType<typeof signIn>>, opts: { startAt?: Date; slug?: string; body?: Record<string, unknown> } = {}) {
  const addressId = await addAddress(t, customer.auth);
  const res = await request(t.app)
    .post("/v1/bookings")
    .set(customer.auth)
    .send({ serviceId: await serviceId(t.ctx, opts.slug ?? "home-cleaning"), addressId, startAt: (opts.startAt ?? THU("10:00")).toISOString(), cleaners: 1, durationMin: 180, bringSupplies: true, payment: "card", ...opts.body })
    .expect(201);
  if (res.body.checkoutUrl) await payDev(t, res.body.checkoutUrl);
  return res.body.booking.id as string;
}

const statusOf = async (id: string) => (await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, id) }))!.status;

describe("Phase 1 · catalog, quote, booking and payment", () => {
  it("serves the catalog and prices the design's preview from the catalog ($168.75, no tax)", async () => {
    const cat = await request(t.app).get("/v1/catalog").expect(200);
    expect(cat.body.services.length).toBe(24);
    expect(cat.body.zones.length).toBe(25);
    const home = cat.body.services.find((s: { slug: string }) => s.slug === "home-cleaning");
    const fridge = home.addons.find((a: { nameEn: string }) => a.nameEn === "Inside fridge");
    // 1 cleaner · 3 hrs · supplies · fridge · weekly, on a Tuesday 10:00 (no time rules)
    const q = await request(t.app)
      .post("/v1/quote")
      .send({ serviceId: home.id, cleaners: 1, durationMin: 180, bringSupplies: true, addonIds: [fridge.id], startAt: fromLocal("2026-12-08", "10:00"), frequency: "weekly" })
      .expect(200);
    // 135 rate − 15% weekly (20.25) + 24 supplies + 30 fridge
    expect(q.body.subtotalFils).toBe(168_75);
    expect(q.body.vatFils).toBe(0);
    expect(q.body.totalFils).toBe(168_75);
  });

  it("applies the midday off-peak −10% and Saturday peak +10%", async () => {
    const id = await serviceId(t.ctx, "home-cleaning");
    const base = { serviceId: id, cleaners: 1, durationMin: 120 };
    const tue10 = await request(t.app).post("/v1/quote").send({ ...base, startAt: fromLocal("2026-12-08", "10:00") }).expect(200);
    const tue12 = await request(t.app).post("/v1/quote").send({ ...base, startAt: fromLocal("2026-12-08", "12:00") }).expect(200);
    const sat10 = await request(t.app).post("/v1/quote").send({ ...base, startAt: fromLocal("2026-12-05", "10:00") }).expect(200);
    expect(tue10.body.subtotalFils).toBe(90_00);
    expect(tue12.body.subtotalFils).toBe(81_00);
    expect(sat10.body.subtotalFils).toBe(99_00);
  });

  it("estimates without time-of-day prices until a time is picked", async () => {
    const id = await serviceId(t.ctx, "home-cleaning");
    t.setNow(fromLocal("2026-12-04", "14:30").toISOString()); // a Friday: tomorrow is peak-priced
    const q = await request(t.app).post("/v1/quote").send({ serviceId: id, cleaners: 1, durationMin: 120 }).expect(200);
    expect(q.body.totalFils).toBe(90_00);
  });

  it("marks times that are too close apart from full ones, and opens on a day that still has times", async () => {
    const id = await serviceId(t.ctx, "home-cleaning");
    const path = `/v1/availability?serviceId=${id}&durationMin=120`;

    t.setNow(fromLocal("2026-12-04", "14:30").toISOString());
    const afternoon = await request(t.app).get(path).expect(200);
    expect(afternoon.body.date).toBe("2026-12-04");
    const slot = (time: string) => afternoon.body.slots.find((s: { time: string }) => s.time === time);
    expect(slot("08:00")).toMatchObject({ tooSoon: true, available: false });
    expect(slot("18:00")).toMatchObject({ tooSoon: false });

    t.setNow(fromLocal("2026-12-04", "23:00").toISOString());
    const night = await request(t.app).get(path).expect(200);
    expect(night.body.date).toBe("2026-12-05");
    const today = await request(t.app).get(`${path}&date=2026-12-04`).expect(200);
    expect(today.body.slots.every((s: { tooSoon: boolean }) => s.tooSoon)).toBe(true);
  });

  it("books, pays on the checkout page, confirms, and schedules dispatch", async () => {
    const c = await signIn(t, "customer");
    const addressId = await addAddress(t, c.auth);
    const res = await request(t.app)
      .post("/v1/bookings")
      .set(c.auth)
      .send({ serviceId: await serviceId(t.ctx, "home-cleaning"), addressId, startAt: THU("10:00").toISOString(), cleaners: 1, durationMin: 180, bringSupplies: true, payment: "card" })
      .expect(201);
    expect(res.body.booking.status).toBe("requested");
    expect(res.body.booking.ref).toMatch(/^PC-2\d{4}$/);
    expect(res.body.checkoutUrl).toMatch(/\/dev\/pay\//);
    await payDev(t, res.body.checkoutUrl);
    const detail = await request(t.app).get(`/v1/bookings/${res.body.booking.id}`).set(c.auth).expect(200);
    expect(detail.body).toMatchObject({ status: "confirmed", paymentStatus: "paid", totalFils: 159_00 }); // 135 + 24 supplies, no tax
    expect(detail.body.checklist.length).toBeGreaterThan(5);
    const list = await request(t.app).get("/v1/bookings?scope=upcoming").set(c.auth).expect(200);
    expect(list.body).toHaveLength(1);
  });

  it("releases an unpaid booking after the hold time", async () => {
    const c = await signIn(t, "customer");
    const addressId = await addAddress(t, c.auth);
    const res = await request(t.app)
      .post("/v1/bookings")
      .set(c.auth)
      .send({ serviceId: await serviceId(t.ctx, "home-cleaning"), addressId, startAt: THU("10:00").toISOString(), durationMin: 120, payment: "card" })
      .expect(201);
    t.advance(16 * 60);
    await runJobs();
    expect(await statusOf(res.body.booking.id)).toBe("cancelled");
  });

  it("keeps a part-paid booking when the hold time passes", async () => {
    const c = await signIn(t, "customer");
    const addressId = await addAddress(t, c.auth);
    const res = await request(t.app)
      .post("/v1/bookings")
      .set(c.auth)
      .send({ serviceId: await serviceId(t.ctx, "home-cleaning"), addressId, startAt: THU("10:00").toISOString(), durationMin: 120, payment: "card" })
      .expect(201);
    const id = res.body.booking.id as string;
    const fin = await adminSession(t, "finance");
    await request(t.app).post(`/v1/admin/bookings/${id}/mark-paid`).set(fin.auth).send({ method: "cash", amountFils: 50_00 }).expect(200);
    t.advance(60 * 60);
    await runJobs();
    const b = await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, id) });
    expect(b).toMatchObject({ status: "requested", paymentStatus: "unpaid", paidFils: 50_00, holdExpiresAt: null });
  });

  it("never sends cleaner pay in the public price list", async () => {
    const res = await request(t.app).get("/v1/catalog").expect(200);
    expect(res.body.services[0].addons.length).toBeGreaterThan(0);
    expect(JSON.stringify(res.body)).not.toMatch(/partnerPay|partnerShare/);
  });

  it("reports a declined card as failed, and an untouched checkout as pending", async () => {
    const c = await signIn(t, "customer");
    const addressId = await addAddress(t, c.auth);
    const res = await request(t.app)
      .post("/v1/bookings")
      .set(c.auth)
      .send({ serviceId: await serviceId(t.ctx, "home-cleaning"), addressId, startAt: THU("10:00").toISOString(), durationMin: 120, payment: "card" })
      .expect(201);
    const url = `/v1/bookings/${res.body.booking.id}`;
    expect((await request(t.app).get(url).set(c.auth).expect(200)).body.lastPaymentState).toBe("pending");
    await paymentFailed(t.ctx, res.body.checkoutUrl.split("/dev/pay/")[1], "Declined");
    expect((await request(t.app).get(url).set(c.auth).expect(200)).body.lastPaymentState).toBe("failed");
  });

  it("refuses bookings sooner than 2 hours and wallet bookings the wallet can't cover", async () => {
    const c = await signIn(t, "customer");
    const addressId = await addAddress(t, c.auth);
    const svc = await serviceId(t.ctx, "home-cleaning");
    const soon = await request(t.app).post("/v1/bookings").set(c.auth).send({ serviceId: svc, addressId, startAt: addMinutes(t.clock.now, 60).toISOString(), durationMin: 120 }).expect(400);
    expect(soon.body.error.code).toBe("too_soon");
    const wallet = await request(t.app).post("/v1/bookings").set(c.auth).send({ serviceId: svc, addressId, startAt: THU("10:00").toISOString(), durationMin: 120, payment: "wallet" }).expect(400);
    expect(wallet.body.error.code).toBe("wallet_insufficient");
  });

  it("applies WELCOME25 on a first booking only", async () => {
    const c = await signIn(t, "customer");
    const first = await bookPaid(c, { body: { promoCode: "WELCOME25" } });
    const b = await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, first) });
    expect(b!.subtotalFils).toBe(159_00 - 25_00);
    const addressId = await addAddress(t, c.auth);
    const again = await request(t.app)
      .post("/v1/bookings")
      .set(c.auth)
      .send({ serviceId: await serviceId(t.ctx, "home-cleaning"), addressId, startAt: THU("14:00").toISOString(), durationMin: 120, promoCode: "WELCOME25" })
      .expect(400);
    expect(["promo_already_used", "promo_first_booking_only"]).toContain(again.body.error.code);
  });
});

describe("Phase 2 · dispatch and the job", () => {
  it("offers to the nearest partner 24 h before, who accepts; a second accept loses", async () => {
    const p1 = await approvedPartner(t, { name: "Sofia Ramirez" });
    const p2 = await approvedPartner(t, { name: "Grace Kim", home: { lat: 34.0407, lng: -118.2468 } }); // Downtown LA, further away
    const c = await signIn(t, "customer");
    const id = await bookPaid(c);
    t.setNow(addMinutes(THU("10:00"), -24 * 60).toISOString());
    await runJobs();
    const offers = await request(t.app).get("/v1/partner/offers").set(p1.auth).expect(200);
    expect(offers.body).toHaveLength(1);
    expect(offers.body[0]).toMatchObject({ payoutFils: 84_00, serviceEn: "Home cleaning" });
    await request(t.app).post(`/v1/partner/offers/${offers.body[0].id}/accept`).set(p1.auth).expect(200);
    expect(await statusOf(id)).toBe("partner_assigned");
    expect((await request(t.app).get("/v1/partner/offers").set(p2.auth).expect(200)).body).toHaveLength(0);
  });

  it("moves to the next partner when an offer times out, and alerts ops after the limit", async () => {
    await approvedPartner(t, { name: "Sofia Ramirez" });
    const p2 = await approvedPartner(t, { name: "Grace Kim", home: { lat: 34.028, lng: -118.482 } });
    const c = await signIn(t, "customer");
    const id = await bookPaid(c);
    t.setNow(addMinutes(THU("10:00"), -24 * 60).toISOString());
    await runJobs();
    t.advance(31);
    await runJobs();
    const offers = await t.ctx.db.select().from(jobOffers).where(eq(jobOffers.bookingId, id));
    expect(offers.map((o) => o.status).sort()).toEqual(["expired", "pending"]);
    expect(offers.find((o) => o.status === "pending")!.partnerId).toBe(p2.id);
    await request(t.app).post(`/v1/partner/offers/${offers.find((o) => o.status === "pending")!.id}/decline`).set(p2.auth).expect(204);
    expect((t.bus as RecordingBus).of("alert").some((e) => (e.payload as { type: string }).type === "unassigned")).toBe(true);
  });

  it("removes entry instructions from old bookings when a customer deletes their account", async () => {
    const c = await signIn(t, "customer");
    const id = await bookPaid(c);
    await t.ctx.db.update(bookings).set({ status: "closed", addressSnapshot: { line1: "1432 7th St", accessNotes: "Gate code 4411" } }).where(eq(bookings.id, id));
    await request(t.app).delete("/v1/me").set(c.auth).send({ confirm: true }).expect(204);
    const kept = await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, id) });
    expect(kept!.addressSnapshot).toEqual({ line1: "1432 7th St" });
  });

  it("records a cleaner's position only while on duty, and shows admin whether they're at the job", async () => {
    const p = await approvedPartner(t, { autoAccept: true });
    const c = await signIn(t, "customer");
    const id = await bookPaid(c);
    t.setNow(addMinutes(THU("10:00"), -24 * 60).toISOString());
    await runJobs();
    t.setNow(addMinutes(THU("10:00"), -30).toISOString());
    const send = (at: { lat: number; lng: number }) => request(t.app).post("/v1/partner/location").set(p.auth).send(at).expect(204);
    const mine = async () => (await cleanersOnDuty(t.ctx)).find((x) => x.id === p.id);
    const faraway = { lat: 34.2, lng: -118.2 };

    await request(t.app).post("/v1/partner/online").set(p.auth).send({ online: false }).expect(200);
    const seen = (t.bus as RecordingBus).of("partner.location").length;
    await send(faraway);
    expect((t.bus as RecordingBus).of("partner.location").length).toBe(seen);
    expect(await mine()).toBeUndefined();

    await request(t.app).post(`/v1/partner/jobs/${id}/start-trip`).set(p.auth).expect(200);
    await send(faraway);
    expect((await mine())?.state).toBe("travelling");

    await request(t.app).post(`/v1/partner/jobs/${id}/check-in`).set(p.auth).send(SANTA_MONICA).expect(200);
    await send(SANTA_MONICA);
    expect((await mine())?.state).toBe("on_site");
    await send(faraway);
    expect((await mine())?.state).toBe("away");
    expect((await liveAlerts(t.ctx)).some((a) => a.type === "away_from_site" && a.bookingId === id)).toBe(true);
    t.setNow(addMinutes(THU("10:00"), 60).toISOString());
    expect((await mine())?.state).toBe("no_signal");
  });

  it("runs the whole job: trip, live location, check-in, photos, checklist, complete, rate → partner paid", async () => {
    const p = await approvedPartner(t, { autoAccept: true });
    const c = await signIn(t, "customer");
    const id = await bookPaid(c);
    t.setNow(addMinutes(THU("10:00"), -24 * 60).toISOString());
    await runJobs();
    expect(await statusOf(id)).toBe("partner_assigned");

    t.setNow(addMinutes(THU("10:00"), -30).toISOString());
    await request(t.app).post(`/v1/partner/jobs/${id}/start-trip`).set(p.auth).expect(200);
    expect(await statusOf(id)).toBe("on_the_way");
    await request(t.app).post("/v1/partner/location").set(p.auth).send({ lat: 34.028, lng: -118.482 }).expect(204);
    const loc = (t.bus as RecordingBus).of("partner.location").find((e) => e.room === `booking:${id}`);
    expect(loc).toBeTruthy();
    const custView = await request(t.app).get(`/v1/bookings/${id}`).set(c.auth).expect(200);
    expect(custView.body.partners[0].location).toEqual({ lat: 34.028, lng: -118.482 });

    const ci = await request(t.app).post(`/v1/partner/jobs/${id}/check-in`).set(p.auth).send(SANTA_MONICA).expect(200);
    expect(ci.body.result.matched).toBe(true);
    expect(await statusOf(id)).toBe("arrived");
    // Location is no longer shared after check-in.
    expect((await request(t.app).get(`/v1/bookings/${id}`).set(c.auth)).body.partners[0].location).toBeUndefined();

    const before = await uploadPhoto(t, p.auth);
    await request(t.app).post(`/v1/partner/jobs/${id}/photos`).set(p.auth).send({ kind: "before", room: "Kitchen", fileKey: before }).expect(201);
    expect(await statusOf(id)).toBe("in_progress");

    const early = await request(t.app).post(`/v1/partner/jobs/${id}/complete`).set(p.auth).expect(409);
    expect(early.body.error.code).toBe("job_incomplete");

    const job = await request(t.app).get(`/v1/partner/jobs/${id}`).set(p.auth).expect(200);
    for (const item of job.body.checklist) await request(t.app).patch(`/v1/partner/jobs/${id}/checklist/${item.id}`).set(p.auth).send({ done: true }).expect(200);
    const after = await uploadPhoto(t, p.auth);
    await request(t.app).post(`/v1/partner/jobs/${id}/photos`).set(p.auth).send({ kind: "after", room: "Kitchen", fileKey: after }).expect(201);
    await request(t.app).post(`/v1/partner/jobs/${id}/complete`).set(p.auth).expect(200);
    expect(await statusOf(id)).toBe("completed");

    await request(t.app).post(`/v1/bookings/${id}/rating`).set(c.auth).send({ stars: 5, comment: "Spotless" }).expect(200);
    expect(await statusOf(id)).toBe("closed");
    expect(await balance(t.ctx, "partner_earnings", p.id)).toBe(84_00);
    const profile = await t.ctx.db.query.partnerProfiles.findFirst({ where: eq(partnerProfiles.userId, p.id) });
    expect(profile).toMatchObject({ jobsDone: 1, ratingCount: 1, ratingSum: 5 });
  });

  it("closes automatically 24 h after completion", async () => {
    const p = await approvedPartner(t, { autoAccept: true });
    const c = await signIn(t, "customer");
    const id = await bookPaid(c);
    t.setNow(addMinutes(THU("10:00"), -24 * 60).toISOString());
    await runJobs();
    for (const to of ["on_the_way", "arrived", "in_progress", "completed"] as const) await transition(t.ctx, id, to, { id: p.id, role: "partner" });
    t.advance(24 * 3600 + 60);
    await runJobs();
    expect(await statusOf(id)).toBe("closed");
  });
});

describe("Phase 2 · partner sign-up", () => {
  it("walks the 7 steps, gets approved, and can go online", async () => {
    const p = await signIn(t, "partner");
    const me0 = await request(t.app).get("/v1/partner/me").set(p.auth).expect(200);
    expect(me0.body).toMatchObject({ applicationStatus: "draft", readyToSubmit: false });
    await request(t.app).post("/v1/partner/online").set(p.auth).send({ online: true }).expect(403);

    const firstZone = (await request(t.app).get("/v1/partner/catalog").set(p.auth).expect(200)).body.zones[0].id;
    await request(t.app)
      .patch("/v1/partner/me")
      .set(p.auth)
      .send({ fullName: "Maria Torres", dateOfBirth: "1993-06-09", nationality: "Philippines", languages: ["English", "Tagalog"], homeArea: "Santa Monica", homeLat: 34.019, homeLng: -118.49, skills: ["home-cleaning"], zoneIds: [firstZone], hasTransport: false })
      .expect(200);
    for (const [type, expiresOn] of [["id_front", null], ["id_back", "2028-08-02"], ["work_authorization", null], ["selfie", null]] as const) {
      const key = await uploadPhoto(t, p.auth, "document");
      await request(t.app).post("/v1/partner/documents").set(p.auth).send({ type, fileKey: key, expiresOn }).expect(201);
    }
    const bankUrl = "/v1/partner/bank";
    const badRouting = await request(t.app).put(bankUrl).set(p.auth).send({ holderName: "Maria Torres", routingNumber: "123456789", accountNumber: "000123456789" }).expect(400);
    expect(badRouting.body.error.code).toBe("invalid_routing_number");
    const badAccount = await request(t.app).put(bankUrl).set(p.auth).send({ holderName: "Maria Torres", routingNumber: "121000358", accountNumber: "12AB5678" }).expect(400);
    expect(badAccount.body.error.code).toBe("invalid_account_number");
    const bank = await request(t.app).put(bankUrl).set(p.auth).send({ holderName: "Maria Torres", routingNumber: "121000358", accountNumber: "000123456789" }).expect(200);
    expect(bank.body).toEqual({ holderName: "Maria Torres", last4: "6789", bankName: null });
    const payer = await adminSession(t, "finance");
    const revealed = await request(t.app).get(`/v1/admin/partners/${p.id}/bank`).set(payer.auth).expect(200);
    expect(revealed.body).toMatchObject({ routingNumber: "121000358", accountNumber: "000123456789" });
    const quiz = await request(t.app).post("/v1/partner/quiz").set(p.auth).send({ answers: [1, 1, 1, 1, 0] }).expect(200);
    expect(quiz.body).toMatchObject({ score: 5, passed: true });
    const submitted = await request(t.app).post("/v1/partner/submit").set(p.auth).expect(200);
    expect(submitted.body.applicationStatus).toBe("submitted");

    const ops = await adminSession(t, "ops");
    const queue = await request(t.app).get("/v1/admin/partners?filter=queue").set(ops.auth).expect(200);
    expect(queue.body.map((r: { id: string }) => r.id)).toContain(p.id);
    await request(t.app).post(`/v1/admin/partners/${p.id}/review`).set(ops.auth).send({ decision: "approve" }).expect(200);
    await request(t.app).post("/v1/partner/online").set(p.auth).send({ online: true }).expect(200);
  });

  it("reminds before documents expire and takes partners offline on expiry", async () => {
    const p = await approvedPartner(t);
    await t.ctx.db.update(partnerProfiles).set({ online: true }).where(eq(partnerProfiles.userId, p.id));
    const key = await uploadPhoto(t, p.auth, "document");
    await request(t.app).post("/v1/partner/documents").set(p.auth).send({ type: "id_back", fileKey: key, expiresOn: "2026-12-10" }).expect(201);
    await t.ctx.db.update(partnerProfiles).set({ online: true }).where(eq(partnerProfiles.userId, p.id));
    const { documentExpiryJob } = await import("../src/modules/partners/partner.service");
    await documentExpiryJob(t.ctx);
    const notes = await request(t.app).get("/v1/me/notifications").set(p.auth).expect(200);
    expect(notes.body.some((n: { title: string }) => n.title.includes("expires in"))).toBe(true);
    t.setNow("2026-12-11T09:00:00Z"); // 11 Dec 01:00 in California
    await documentExpiryJob(t.ctx);
    expect((await t.ctx.db.query.partnerProfiles.findFirst({ where: eq(partnerProfiles.userId, p.id) }))!.online).toBe(false);
  });
});

describe("Phase 3 · live operations", () => {
  it("serves the overview, live board, alerts and reports to admins only", async () => {
    const c = await signIn(t, "customer");
    await bookPaid(c);
    const ops = await adminSession(t, "ops");
    await request(t.app).get("/v1/admin/overview").set(ops.auth).expect(200);
    const live = await request(t.app).get("/v1/admin/live").set(ops.auth).expect(200);
    expect(live.body.columns).toHaveProperty("unassigned");
    await request(t.app).get("/v1/admin/reports").set(ops.auth).expect(200);
    const list = await request(t.app).get("/v1/admin/bookings?status=confirmed").set(ops.auth).expect(200);
    expect(list.body.total).toBe(1);
    await request(t.app).get("/v1/admin/overview").set(c.auth).expect(403);
  });

  it("raises and resolves SOS", async () => {
    const p = await approvedPartner(t);
    const sos = await request(t.app).post("/v1/partner/sos").set(p.auth).send({ lat: 34.019, lng: -118.49 }).expect(201);
    const ops = await adminSession(t, "ops");
    const alerts = await request(t.app).get("/v1/admin/alerts").set(ops.auth).expect(200);
    expect(alerts.body[0].type).toBe("sos");
    await request(t.app).post(`/v1/admin/sos/${sos.body.id}/resolve`).set(ops.auth).send({ note: "Called, all fine" }).expect(200);
  });
});

describe("Phase 4 · money and care", () => {
  it("charges $20 for cancelling within 24 h and refunds the rest", async () => {
    const c = await signIn(t, "customer");
    const id = await bookPaid(c, { startAt: fromLocal("2026-12-01", "10:00") }); // 10 hours from now
    const res = await request(t.app).post(`/v1/bookings/${id}/cancel`).set(c.auth).send({ reason: "My plans changed" }).expect(200);
    expect(res.body).toMatchObject({ feeFils: 20_00, refundFils: 159_00 - 20_00 });
    const b = await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, id) });
    expect(b).toMatchObject({ status: "cancelled", refundedFils: 139_00, paymentStatus: "partially_refunded" });
  });

  it("phone booking with cash: Ops can't mark paid, Finance can; refund limits by role", async () => {
    const ops = await adminSession(t, "ops");
    const fin = await adminSession(t, "finance");
    const res = await request(t.app)
      .post("/v1/admin/bookings")
      .set(ops.auth)
      .send({
        customer: { phone: "(213) 555-0123", name: "Priya Menon" },
        address: { line1: "812 N Orange Dr", area: "Hollywood", lat: 34.0928, lng: -118.3287 },
        serviceId: await serviceId(t.ctx, "deep-cleaning"),
        startAt: THU("09:00").toISOString(),
        cleaners: 2,
        durationMin: 240,
        payment: "cash",
      })
      .expect(201);
    const id = res.body.booking.id;
    expect(res.body.booking.status).toBe("confirmed");
    const denied = await request(t.app).post(`/v1/admin/bookings/${id}/mark-paid`).set(ops.auth).send({ method: "cash" }).expect(403);
    expect(denied.body.error.code).toBe("forbidden");
    await request(t.app).post(`/v1/admin/bookings/${id}/mark-paid`).set(fin.auth).send({ method: "cash", note: "Collected at the door" }).expect(200);
    expect((await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, id) }))!.paymentStatus).toBe("paid");
    const over = await request(t.app).post(`/v1/admin/bookings/${id}/refund`).set(ops.auth).send({ amountFils: 150_00, reason: "Goodwill" }).expect(403);
    expect(over.body.error.code).toBe("refund_over_limit");
    await request(t.app).post(`/v1/admin/bookings/${id}/refund`).set(ops.auth).send({ amountFils: 50_00, reason: "Goodwill", destination: "wallet" }).expect(200);
  });

  it("dispute: customer reports, support offers, customer picks a refund, partner pay released minus a deduction", async () => {
    const p = await approvedPartner(t, { autoAccept: true });
    const c = await signIn(t, "customer");
    const id = await bookPaid(c);
    t.setNow(addMinutes(THU("10:00"), -24 * 60).toISOString());
    await runJobs();
    for (const to of ["on_the_way", "arrived", "in_progress", "completed"] as const) await transition(t.ctx, id, to, { id: p.id, role: "partner" });

    const photo = await uploadPhoto(t, c.auth, "issue");
    const issue = await request(t.app).post("/v1/issues").set(c.auth).send({ bookingId: id, type: "missed_area", description: "The balcony wasn't cleaned.", photoKeys: [photo] }).expect(201);
    expect(issue.body.isDispute).toBe(true);
    expect(await statusOf(id)).toBe("disputed");

    const support = await adminSession(t, "support");
    const offered = await request(t.app)
      .post(`/v1/admin/issues/${issue.body.id}/offer`)
      .set(support.auth)
      .send({ options: [{ kind: "reclean", amountFils: 0, label: "Free re-clean" }, { kind: "refund", amountFils: 42_00, label: "Refund $42" }, { kind: "credit", amountFils: 50_00, label: "$50 wallet credit" }] })
      .expect(200);
    const refundOpt = offered.body.offeredResolutions.find((o: { kind: string }) => o.kind === "refund");
    await request(t.app).post(`/v1/issues/${issue.body.id}/choose`).set(c.auth).send({ optionId: refundOpt.id }).expect(200);
    await request(t.app).post(`/v1/admin/issues/${issue.body.id}/resolve`).set(support.auth).send({ partnerOutcome: "deduct", deductionFils: 28_00, note: "Balcony share deducted" }).expect(200);
    expect(await statusOf(id)).toBe("closed");
    expect(await balance(t.ctx, "partner_earnings", p.id)).toBe(84_00 - 28_00);
    expect((await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, id) }))!.refundedFils).toBe(42_00);
  });

  it("Finance records a payout up to what's owed", async () => {
    const p = await approvedPartner(t, { autoAccept: true });
    const c = await signIn(t, "customer");
    const id = await bookPaid(c);
    t.setNow(addMinutes(THU("10:00"), -24 * 60).toISOString());
    await runJobs();
    for (const to of ["on_the_way", "arrived", "in_progress", "completed"] as const) await transition(t.ctx, id, to, { id: p.id, role: "partner" });
    await transition(t.ctx, id, "closed", { id: c.id, role: "customer" });
    const fin = await adminSession(t, "finance");
    const balances = await request(t.app).get("/v1/admin/finance/balances").set(fin.auth).expect(200);
    expect(balances.body[0]).toMatchObject({ partnerId: p.id, payableFils: 84_00 });
    const tooMuch = await request(t.app).post("/v1/admin/finance/payouts").set(fin.auth).send({ partnerId: p.id, amountFils: 200_00, method: "bank_transfer", bankReference: "FT123" }).expect(400);
    expect(tooMuch.body.error.code).toBe("payout_too_large");
    await request(t.app).post("/v1/admin/finance/payouts").set(fin.auth).send({ partnerId: p.id, amountFils: 84_00, method: "bank_transfer", bankReference: "FT123" }).expect(201);
    expect(await balance(t.ctx, "partner_earnings", p.id)).toBe(0);
    const payouts = await request(t.app).get("/v1/partner/payouts").set(p.auth).expect(200);
    expect(payouts.body[0]).toMatchObject({ amountFils: 84_00, bankReference: "FT123" });
  });

  it("extra charge: technician requests, customer approves and pays from wallet, partner gets the share", async () => {
    const p = await approvedPartner(t, { autoAccept: true });
    const c = await signIn(t, "customer");
    const id = await bookPaid(c, { slug: "ac-cleaning", body: { units: 3, durationMin: undefined, bringSupplies: false } });
    t.setNow(addMinutes(THU("10:00"), -24 * 60).toISOString());
    await runJobs();
    for (const to of ["on_the_way", "arrived"] as const) await transition(t.ctx, id, to, { id: p.id, role: "partner" });
    const job = await request(t.app).get(`/v1/partner/jobs/${id}`).set(p.auth).expect(200);
    const gas = job.body.priceList.find((a: { nameEn: string }) => a.nameEn.startsWith("Gas"));
    const photo = await uploadPhoto(t, p.auth, "extra_charge");
    const req = await request(t.app).post(`/v1/partner/jobs/${id}/extra-charges`).set(p.auth).send({ addonId: gas.id, photoKey: photo, note: "Low on refrigerant" }).expect(201);
    const fin = await adminSession(t, "finance");
    await request(t.app).post(`/v1/admin/customers/${c.id}/wallet-credit`).set(fin.auth).send({ amountFils: 200_00, reason: "Test top-up" }).expect(201);
    const decided = await request(t.app).post(`/v1/bookings/${id}/extra-charges/${req.body.result.id}`).set(c.auth).send({ approve: true }).expect(200);
    expect(decided.body.status).toBe("paid");
    for (const to of ["in_progress", "completed"] as const) await transition(t.ctx, id, to, { id: p.id, role: "partner" });
    await transition(t.ctx, id, "closed", { id: c.id, role: "customer" });
    // AC: 60% of 3 × $110 = $198, plus $90 gas share
    expect(await balance(t.ctx, "partner_earnings", p.id)).toBe(198_00 + 90_00);
  });

  it("extra charge paid by card after the job closed: pay page reopens, finance and partner pay include it", async () => {
    const p = await approvedPartner(t, { autoAccept: true });
    const c = await signIn(t, "customer");
    const id = await bookPaid(c, { slug: "ac-cleaning", body: { units: 3, durationMin: undefined, bringSupplies: false } });
    t.setNow(addMinutes(THU("10:00"), -24 * 60).toISOString());
    await runJobs();
    for (const to of ["on_the_way", "arrived"] as const) await transition(t.ctx, id, to, { id: p.id, role: "partner" });
    const job = await request(t.app).get(`/v1/partner/jobs/${id}`).set(p.auth).expect(200);
    const gas = job.body.priceList.find((a: { nameEn: string }) => a.nameEn.startsWith("Gas"));
    const photo = await uploadPhoto(t, p.auth, "extra_charge");
    const req = await request(t.app).post(`/v1/partner/jobs/${id}/extra-charges`).set(p.auth).send({ addonId: gas.id, photoKey: photo }).expect(201);
    const charge = `/v1/bookings/${id}/extra-charges/${req.body.result.id}`;
    const approved = await request(t.app).post(charge).set(c.auth).send({ approve: true }).expect(200);
    const again = await request(t.app).post(`${charge}/pay`).set(c.auth).send({}).expect(200);
    expect(again.body.checkoutUrl).toBe(approved.body.checkoutUrl);
    for (const to of ["in_progress", "completed"] as const) await transition(t.ctx, id, to, { id: p.id, role: "partner" });
    await transition(t.ctx, id, "closed", { id: c.id, role: "customer" });
    expect(await balance(t.ctx, "partner_earnings", p.id)).toBe(198_00);

    const fin = await adminSession(t, "finance");
    const before = (await request(t.app).get("/v1/admin/finance/summary?month=2026-12").set(fin.auth).expect(200)).body;
    await payDev(t, again.body.checkoutUrl);
    const after = (await request(t.app).get("/v1/admin/finance/summary?month=2026-12").set(fin.auth).expect(200)).body;
    expect(after.grossFils - before.grossFils).toBe(150_00); // $150 gas top-up, no tax
    expect(after.vatFils - before.vatFils).toBe(0);
    expect(after.netCommissionFils - before.netCommissionFils).toBe(150_00 - 90_00);
    expect(await balance(t.ctx, "partner_earnings", p.id)).toBe(198_00 + 90_00);
  });

  it("cash booking: money for an extra doesn't pay off the booking price", async () => {
    const p = await approvedPartner(t, { autoAccept: true });
    const c = await signIn(t, "customer");
    const addressId = await addAddress(t, c.auth);
    const fin = await adminSession(t, "super_admin");
    const created = await request(t.app)
      .post("/v1/admin/bookings")
      .set(fin.auth)
      .send({ customer: { phone: c.phone }, addressId, serviceId: await serviceId(t.ctx, "ac-cleaning"), startAt: THU("10:00").toISOString(), units: 3, payment: "cash" })
      .expect(201);
    const id = (created.body.booking?.id ?? created.body.id) as string;
    const price = (await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, id) }))!.totalFils;
    t.setNow(addMinutes(THU("10:00"), -24 * 60).toISOString());
    await runJobs();
    for (const to of ["on_the_way", "arrived"] as const) await transition(t.ctx, id, to, { id: p.id, role: "partner" });
    const job = await request(t.app).get(`/v1/partner/jobs/${id}`).set(p.auth).expect(200);
    const gas = job.body.priceList.find((a: { nameEn: string }) => a.nameEn.startsWith("Gas"));
    const photo = await uploadPhoto(t, p.auth, "extra_charge");
    const req = await request(t.app).post(`/v1/partner/jobs/${id}/extra-charges`).set(p.auth).send({ addonId: gas.id, photoKey: photo }).expect(201);
    const approved = await request(t.app).post(`/v1/bookings/${id}/extra-charges/${req.body.result.id}`).set(c.auth).send({ approve: true }).expect(200);
    await payDev(t, approved.body.checkoutUrl);
    const admin = await adminSession(t, "finance");
    await request(t.app).post(`/v1/admin/bookings/${id}/mark-paid`).set(admin.auth).send({ method: "cash" }).expect(200);
    const b = await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, id) });
    expect(b).toMatchObject({ paymentStatus: "paid", paidFils: price + 150_00 });
  });

  it("admin customer list shows each customer's own bookings, spend and area", async () => {
    await approvedPartner(t, { autoAccept: true });
    const c = await signIn(t, "customer");
    const addressId = await addAddress(t, c.auth);
    const admin = await adminSession(t, "super_admin");
    const created = await request(t.app)
      .post("/v1/admin/bookings")
      .set(admin.auth)
      .send({ customer: { phone: c.phone }, addressId, serviceId: await serviceId(t.ctx, "ac-cleaning"), startAt: THU("14:00").toISOString(), units: 1, payment: "cash" })
      .expect(201);
    const id = (created.body.booking?.id ?? created.body.id) as string;
    await request(t.app).post(`/v1/admin/bookings/${id}/mark-paid`).set(admin.auth).send({ method: "cash" }).expect(200);
    const booking = await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, id) });
    const list = await request(t.app).get(`/v1/admin/customers?q=${encodeURIComponent(c.phone)}`).set(admin.auth).expect(200);
    expect(list.body.rows[0]).toMatchObject({ bookings: 1, lifetimeSpendFils: booking!.paidFils });
    expect(list.body.rows[0].area).toBeTruthy();
    expect(list.body.rows[0].lastBookingAt).toBeTruthy();
  });

  it("referral: friend's first booking is discounted; referrer is credited when it's done", async () => {
    const a = await signIn(t, "customer");
    const code = (await request(t.app).get("/v1/me/referral").set(a.auth).expect(200)).body.code;
    const b = await signIn(t, "customer");
    await request(t.app).post("/v1/me/referral").set(b.auth).send({ code }).expect(200);
    const id = await bookPaid(b);
    expect((await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, id) }))!.subtotalFils).toBe(159_00 - 25_00);
    await t.ctx.db.update(bookings).set({ status: "completed" }).where(eq(bookings.id, id));
    await transition(t.ctx, id, "closed", { id: b.id, role: "customer" });
    expect(await balance(t.ctx, "customer_wallet", a.id)).toBe(25_00);
  });
});

describe("price shown = price charged", () => {
  it("the quote includes a referred customer's friend discount, the same as the booking", async () => {
    const a = await signIn(t, "customer");
    const code = (await request(t.app).get("/v1/me/referral").set(a.auth).expect(200)).body.code;
    const b = await signIn(t, "customer");
    await request(t.app).post("/v1/me/referral").set(b.auth).send({ code }).expect(200);
    const body = { serviceId: await serviceId(t.ctx, "home-cleaning"), cleaners: 1, durationMin: 180, bringSupplies: true, startAt: THU("10:00").toISOString() };
    const anon = await request(t.app).post("/v1/quote").send(body).expect(200);
    const mine = await request(t.app).post("/v1/quote").set(b.auth).send(body).expect(200);
    expect(mine.body.totalFils).toBeLessThan(anon.body.totalFils);
    expect(mine.body.lines.some((l: { label: string }) => l.label === "Friend referral")).toBe(true);
    const id = await bookPaid(b);
    expect((await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, id) }))!.totalFils).toBe(mine.body.totalFils);
  });

  it("pays an unpaid booking from the wallet", async () => {
    const c = await signIn(t, "customer");
    const addressId = await addAddress(t, c.auth);
    const res = await request(t.app).post("/v1/bookings").set(c.auth).send({ serviceId: await serviceId(t.ctx, "home-cleaning"), addressId, startAt: THU("10:00").toISOString(), durationMin: 120, payment: "card" }).expect(201);
    const fin = await adminSession(t, "finance");
    await request(t.app).post(`/v1/admin/customers/${c.id}/wallet-credit`).set(fin.auth).send({ amountFils: 200_00, reason: "test" }).expect(201);
    await request(t.app).post(`/v1/bookings/${res.body.booking.id}/pay`).set(c.auth).send({ method: "wallet" }).expect(200);
    expect(await statusOf(res.body.booking.id)).toBe("confirmed");
  });
});

describe("Phase 5 · subscriptions and business accounts", () => {
  it("weekly subscription: first visit paid, later visits created and charged 48 h before", async () => {
    const c = await signIn(t, "customer");
    const addressId = await addAddress(t, c.auth);
    const res = await request(t.app)
      .post("/v1/bookings")
      .set(c.auth)
      .send({ serviceId: await serviceId(t.ctx, "home-cleaning"), addressId, startAt: THU("10:00").toISOString(), durationMin: 180, bringSupplies: true, frequency: "weekly", payment: "card" })
      .expect(201);
    await payDev(t, res.body.checkoutUrl);
    const subs = await request(t.app).get("/v1/subscriptions").set(c.auth).expect(200);
    expect(subs.body[0].frequency).toBe("weekly");
    const visits = await t.ctx.db.select().from(bookings).where(eq(bookings.subscriptionId, res.body.subscriptionId));
    expect(visits.length).toBeGreaterThanOrEqual(2);
    const second = visits.find((v) => v.startAt.getTime() === addMinutes(THU("10:00"), 7 * 1440).getTime())!;
    expect(second.status).toBe("requested");
    t.setNow(addMinutes(second.startAt, -48 * 60 + 1).toISOString());
    await runJobs();
    expect(await statusOf(second.id)).toBe("confirmed");
    // Skipping a paid visit refunds it in full.
    await request(t.app).post(`/v1/subscriptions/${res.body.subscriptionId}/visits/${second.id}/skip`).set(c.auth).expect(204);
    expect((await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, second.id) }))).toMatchObject({ status: "cancelled", paymentStatus: "refunded" });
  });

  it("business: contract visits are created on schedule, invoiced monthly, and marked paid", async () => {
    const sup = await adminSession(t, "super_admin");
    const biz = await request(t.app).post("/v1/admin/businesses").set(sup.auth).send({ name: "Pacific Ventures LLC", trn: "12-3456789", owner: { phone: "(213) 555-0144", name: "Daniel Brooks" } }).expect(201);
    const site = await request(t.app)
      .post(`/v1/admin/businesses/${biz.body.id}/sites`)
      .set(sup.auth)
      .send({ name: "Downtown LA HQ", address: { line1: "633 W 5th St, Suite 1200", area: "Downtown LA", lat: 34.0503, lng: -118.2551 }, areaM2: 450 })
      .expect(201);
    await request(t.app)
      .post(`/v1/admin/businesses/${biz.body.id}/contracts`)
      .set(sup.auth)
      .send({ siteId: site.body.id, serviceId: await serviceId(t.ctx, "office-cleaning"), description: "Office cleaning, Mon–Fri", schedule: { days: [1, 2, 3, 4, 5], startTime: "18:00", durationMin: 180, cleaners: 2, bringSupplies: true }, visitPriceFils: 320_00, startsOn: "2026-12-01", endsOn: "2026-12-31" })
      .expect(201);
    const visits = await t.ctx.db.select().from(bookings).where(eq(bookings.businessId, biz.body.id));
    expect(visits.length).toBeGreaterThanOrEqual(8);
    expect(visits.every((v) => v.status === "confirmed" && v.paymentMethod === "invoice" && v.subtotalFils === 320_00 && v.vatFils === 0 && v.totalFils === 320_00)).toBe(true);

    // The owner sees it in the app.
    const owner = await signIn(t, "customer", "+12135550144");
    const mine = await request(t.app).get("/v1/business").set(owner.auth).expect(200);
    expect(mine.body[0]).toMatchObject({ name: "Pacific Ventures LLC", role: "owner" });
    await request(t.app).get(`/v1/business/${biz.body.id}`).set(owner.auth).expect(200);

    for (const v of visits.slice(0, 2)) await t.ctx.db.update(bookings).set({ status: "closed" }).where(eq(bookings.id, v.id));
    const invoices = await request(t.app).post("/v1/admin/invoices/generate").set(sup.auth).send({ month: "2026-12" }).expect(200);
    expect(invoices.body[0]).toMatchObject({ subtotalFils: 640_00, vatFils: 0, totalFils: 640_00 });
    await request(t.app).post(`/v1/admin/invoices/${invoices.body[0].id}/mark-paid`).set(sup.auth).send({ reference: "TT-778812" }).expect(200);
    const paid = await t.ctx.db.select().from(bookings).where(and(eq(bookings.invoiceId, invoices.body[0].id)));
    expect(paid.every((b) => b.paymentStatus === "paid")).toBe(true);
  });

  it("business: approved extra charges are invoiced exactly once, also when approved after the visit was invoiced", async () => {
    const p = await approvedPartner(t, { autoAccept: true });
    const sup = await adminSession(t, "super_admin");
    const biz = await request(t.app).post("/v1/admin/businesses").set(sup.auth).send({ name: "Ocean Park Offices LLC", owner: { phone: "(213) 555-0145", name: "Sara Bennett" } }).expect(201);
    const owner = await signIn(t, "customer", "+12135550145");
    // Wallet credit stays untouched: business extras go on the invoice.
    await request(t.app).post(`/v1/admin/customers/${owner.id}/wallet-credit`).set(sup.auth).send({ amountFils: 500_00, reason: "test" }).expect(201);
    const id = await bookPaid(owner, { slug: "ac-cleaning", body: { units: 3, durationMin: undefined, bringSupplies: false, businessId: biz.body.id, payment: "invoice" } });
    const booked = (await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, id) }))!;
    t.setNow(addMinutes(THU("10:00"), -24 * 60).toISOString());
    await runJobs();
    for (const to of ["on_the_way", "arrived"] as const) await transition(t.ctx, id, to, { id: p.id, role: "partner" });
    const job = await request(t.app).get(`/v1/partner/jobs/${id}`).set(p.auth).expect(200);
    const gas = job.body.priceList.find((a: { nameEn: string }) => a.nameEn.startsWith("Gas"));
    const requestExtra = async () => {
      const photo = await uploadPhoto(t, p.auth, "extra_charge");
      const res = await request(t.app).post(`/v1/partner/jobs/${id}/extra-charges`).set(p.auth).send({ addonId: gas.id, photoKey: photo }).expect(201);
      return res.body.result.id as string;
    };
    const approve = (chargeId: string) => request(t.app).post(`/v1/bookings/${id}/extra-charges/${chargeId}`).set(owner.auth).send({ approve: true }).expect(200);
    const early = await requestExtra();
    const late = await requestExtra();
    expect((await approve(early)).body.status).toBe("paid");
    for (const to of ["in_progress", "completed"] as const) await transition(t.ctx, id, to, { id: p.id, role: "partner" });
    await transition(t.ctx, id, "closed", { id: owner.id, role: "customer" });

    const generate = async () => (await request(t.app).post("/v1/admin/invoices/generate").set(sup.auth).send({ month: "2026-12" }).expect(200)).body;
    const summary = async () => (await request(t.app).get("/v1/admin/finance/summary?month=2026-12").set(sup.auth).expect(200)).body;
    const balances = async () => (await t.ctx.db.query.bookings.findFirst({ where: eq(bookings.id, id) }))!;
    const limit = 10_000_00;
    await t.ctx.db.update(businessAccounts).set({ creditLimitFils: limit }).where(eq(businessAccounts.id, biz.body.id));
    const expectOwed = async (owed: number) => {
      expect(await withinCredit(t.ctx, biz.body.id, limit - owed)).toBe(true);
      expect(await withinCredit(t.ctx, biz.body.id, limit - owed + 1)).toBe(false);
    };

    await expectOwed(booked.totalFils + 150_00); // visit and extra, not billed yet
    const [first] = await generate();
    await expectOwed(booked.totalFils + 150_00); // the same two, now on an unpaid invoice
    expect(first).toMatchObject({ subtotalFils: booked.subtotalFils + 150_00, vatFils: 0, totalFils: booked.totalFils + 150_00 });
    expect(first.lines).toHaveLength(2);
    expect(first.lines[1]).toMatchObject({ extraChargeIds: [early], amountFils: 150_00 });
    expect(await generate()).toEqual([]);

    // Approved after the visit was invoiced and closed: partner gets the share now, the business is billed next time.
    const partnerBefore = await balance(t.ctx, "partner_earnings", p.id);
    await approve(late);
    expect(await balance(t.ctx, "partner_earnings", p.id)).toBe(partnerBefore + 90_00);
    const finance = await summary();
    expect(finance.grossFils).toBe(booked.totalFils + 300_00);

    await request(t.app).post(`/v1/admin/invoices/${first.id}/mark-paid`).set(sup.auth).send({ reference: "TT-1" }).expect(200);
    expect(await balances()).toMatchObject({ paymentStatus: "paid", paidFils: booked.totalFils });
    await expectOwed(150_00); // the late extra, waiting for the next invoice

    const [second] = await generate();
    await expectOwed(150_00);
    expect(second).toMatchObject({ subtotalFils: 150_00, vatFils: 0, totalFils: 150_00 });
    expect(second.lines).toMatchObject([{ extraChargeIds: [late], amountFils: 150_00 }]);
    expect(await generate()).toEqual([]);

    // An invoice holding only an extra can be paid by card, and leaves the visit's balance alone.
    const checkout = await request(t.app).post(`/v1/business/invoices/${second.id}/pay`).set(owner.auth).send({}).expect(200);
    await payDev(t, checkout.body.checkoutUrl);
    await expectOwed(0);
    expect(await balances()).toMatchObject({ paymentStatus: "paid", paidFils: booked.totalFils, invoiceId: first.id });
    expect(await balance(t.ctx, "customer_wallet", owner.id)).toBe(500_00);
    expect(await summary()).toMatchObject({ grossFils: finance.grossFils, vatFils: finance.vatFils, netCommissionFils: finance.netCommissionFils });
    const charges = await t.ctx.db.select().from(extraCharges).where(eq(extraCharges.bookingId, id));
    expect(new Set(charges.map((c) => c.invoiceId))).toEqual(new Set([first.id, second.id]));
  });

  it("ledger never double-pays a closed booking", async () => {
    const p = await approvedPartner(t, { autoAccept: true });
    const c = await signIn(t, "customer");
    const id = await bookPaid(c);
    t.setNow(addMinutes(THU("10:00"), -24 * 60).toISOString());
    await runJobs();
    for (const to of ["on_the_way", "arrived", "in_progress", "completed", "closed"] as const) await transition(t.ctx, id, to, { id: p.id, role: to === "closed" ? "customer" : "partner" });
    const { settleBooking } = await import("../src/modules/money/settlement");
    await settleBooking(t.ctx, id);
    const rows = await t.ctx.db.select().from(ledgerEntries).where(and(eq(ledgerEntries.bookingId, id), eq(ledgerEntries.kind, "job_pay")));
    expect(rows).toHaveLength(1);
  });
});

describe("service checklist switches and size pricing", () => {
  it("adds size fees only when priced, and leaves switched-off tasks out of the public list", async () => {
    const ops = await adminSession(t, "super_admin");
    const before = await request(t.app).get("/v1/catalog").expect(200);
    const service = before.body.services.find((s: { slug: string }) => s.slug === "home-cleaning");
    const body = { serviceId: service.id, cleaners: 1, durationMin: 180, bathrooms: 4, sqft: 2600 };
    const plain = await request(t.app).post("/v1/quote").send(body).expect(200);

    await request(t.app).put("/v1/admin/settings/sizePricing").set(ops.auth).send({ includedBathrooms: 2, extraBathroomFils: 1000, includedSqft: 1500, stepSqft: 500, stepFils: 2000 }).expect(200);
    const sized = await request(t.app).post("/v1/quote").send(body).expect(200);
    // 2 extra bathrooms ($20) + 1,100 extra sq ft = 3 blocks ($60)
    expect(sized.body.subtotalFils - plain.body.subtotalFils).toBe(8000);

    const catalog = await request(t.app).get("/v1/admin/catalog").set(ops.auth).expect(200);
    const full = catalog.body.services.find((s: { id: string }) => s.id === service.id);
    const first = full.checklist[0];
    const { id: _id, addons: _addons, createdAt: _c, updatedAt: _u, ...fields } = full;
    await request(t.app).put(`/v1/admin/services/${service.id}`).set(ops.auth).send({ ...fields, checklist: [{ ...first, off: [first.tasks[0]] }, ...full.checklist.slice(1)] }).expect(200);
    const after = await request(t.app).get("/v1/catalog").expect(200);
    const listed = after.body.services.find((s: { id: string }) => s.id === service.id).checklist.find((r: { room: string }) => r.room === first.room);
    expect(listed?.tasks ?? []).not.toContain(first.tasks[0]);
  });
});
