import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { adminSession, approvedPartner, serviceId, setup, THU, type T } from "./flows.helpers";

let t: T;
beforeEach(async () => {
  t = await setup();
});
afterEach(async () => {
  await t.handle.close();
});

const body = async (extra: Record<string, unknown> = {}) => ({
  customer: { phone: "(213) 555-0177", name: "Multi Test" },
  address: { line1: "812 N Orange Dr", area: "Hollywood", lat: 34.0928, lng: -118.3287 },
  serviceId: await serviceId(t.ctx, "home-cleaning"),
  startAt: THU("09:00").toISOString(),
  cleaners: 1,
  durationMin: 120,
  payment: "cash",
  ...extra,
});

describe("one booking with several services", () => {
  it("prices each service, adds them up, and the visit lasts as long as all of them", async () => {
    const ops = await adminSession(t, "ops");
    const single = await request(t.app).post("/v1/admin/quote").set(ops.auth).send({ serviceId: await serviceId(t.ctx, "home-cleaning"), startAt: THU("09:00").toISOString(), cleaners: 1, durationMin: 120 }).expect(200);
    const second = await request(t.app).post("/v1/admin/quote").set(ops.auth).send({ serviceId: await serviceId(t.ctx, "deep-cleaning"), startAt: THU("09:00").toISOString(), cleaners: 1, durationMin: 180 }).expect(200);
    const both = await request(t.app)
      .post("/v1/admin/quote")
      .set(ops.auth)
      .send({ serviceId: await serviceId(t.ctx, "home-cleaning"), startAt: THU("09:00").toISOString(), cleaners: 1, durationMin: 120, extraServices: [{ serviceId: await serviceId(t.ctx, "deep-cleaning"), durationMin: 180 }] })
      .expect(200);
    expect(both.body.subtotalFils).toBe(single.body.subtotalFils + second.body.subtotalFils);
    expect(both.body.vatFils).toBe(single.body.vatFils + second.body.vatFils);
    expect(both.body.totalFils).toBe(single.body.totalFils + second.body.totalFils);
    expect(both.body.durationMin).toBe(300);
    expect(both.body.services).toHaveLength(2);
    expect(both.body.lines.some((l: { label: string }) => l.label.startsWith("Deep cleaning: "))).toBe(true);
  });

  it("a normal booking has no extra services", async () => {
    const ops = await adminSession(t, "ops");
    const res = await request(t.app).post("/v1/admin/bookings").set(ops.auth).send(await body()).expect(201);
    expect(res.body.booking.extraServices).toEqual([]);
    expect(res.body.booking.durationMin).toBe(120);
  });

  it("freeDays lists days only when field staff are free for the visit", async () => {
    const sid = await serviceId(t.ctx, "home-cleaning");
    const q = `/v1/availability?serviceId=${sid}&durationMin=180&cleaners=1&freeDays=1`;
    expect((await request(t.app).get(q).expect(200)).body.freeDays).toEqual([]);
    await approvedPartner(t, { skills: ["home-cleaning"] });
    const days = (await request(t.app).get(q).expect(200)).body.freeDays as string[];
    expect(days.length).toBeGreaterThan(0);
    // A second service the partner doesn't do removes every day.
    const other = await serviceId(t.ctx, "ac-cleaning");
    expect((await request(t.app).get(`${q}&extraServiceIds=${other}`).expect(200)).body.freeDays).toEqual([]);
  });
});
